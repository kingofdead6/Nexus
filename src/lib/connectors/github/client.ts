import { getConfig } from "@/lib/config";
import { errors } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";

/**
 * GitHub REST client (spec §6).
 *
 * READ-ONLY by construction: this client exposes no method that writes. Nexus
 * must never modify repositories, commits, branches, issues, or pull requests,
 * so the capability simply does not exist here.
 */

const API = "https://api.github.com";

export interface GitHubRepository {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  updatedAt: string;
  language: string | null;
  size: number;
}

export interface GitHubTreeEntry {
  path: string;
  sha: string;
  size: number;
  type: "blob" | "tree";
}

export class GitHubClient {
  constructor(private readonly accessToken: string) {}

  private async request<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await fetch(`${API}${path}`, {
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal,
    });

    if (response.ok) return (await response.json()) as T;

    // Rate limiting has a distinct, actionable message rather than a generic
    // failure (spec §37).
    if (response.status === 403 || response.status === 429) {
      const reset = response.headers.get("x-ratelimit-reset");
      const remaining = response.headers.get("x-ratelimit-remaining");
      if (remaining === "0") {
        const waitSeconds = reset
          ? Math.max(0, Number(reset) * 1000 - Date.now()) / 1000
          : 60;
        throw errors.rateLimited(Math.ceil(waitSeconds));
      }
    }

    if (response.status === 401) {
      throw errors.integrationNotConfigured("GitHub", ["a valid access token"]);
    }

    if (response.status === 404) {
      throw errors.notFound("The GitHub resource");
    }

    logger.error("github.request_failed", { status: response.status, path });
    throw errors.internal(
      new Error(`GitHub returned ${response.status} for ${path}`),
    );
  }

  async getViewer(): Promise<{ id: number; login: string; avatarUrl: string }> {
    const user = await this.request<{
      id: number;
      login: string;
      avatar_url: string;
    }>("/user");
    return { id: user.id, login: user.login, avatarUrl: user.avatar_url };
  }

  /** Repositories the token can read, newest activity first. */
  async listRepositories(): Promise<GitHubRepository[]> {
    const repos: GitHubRepository[] = [];

    // Paginate rather than take the first page: a developer with 150 repos
    // should still see the one they want.
    for (let page = 1; page <= 5; page++) {
      const batch = await this.request<
        Array<{
          id: number;
          name: string;
          full_name: string;
          private: boolean;
          default_branch: string;
          description: string | null;
          updated_at: string;
          language: string | null;
          size: number;
        }>
      >(`/user/repos?per_page=100&sort=updated&page=${page}`);

      repos.push(
        ...batch.map((repo) => ({
          id: repo.id,
          name: repo.name,
          fullName: repo.full_name,
          private: repo.private,
          defaultBranch: repo.default_branch,
          description: repo.description,
          updatedAt: repo.updated_at,
          language: repo.language,
          size: repo.size,
        })),
      );

      if (batch.length < 100) break;
    }

    return repos;
  }

  /** Flat listing of every file at a ref, in one request. */
  async listTree(
    fullName: string,
    ref: string,
    signal?: AbortSignal,
  ): Promise<{ entries: GitHubTreeEntry[]; truncated: boolean }> {
    const data = await this.request<{
      tree: Array<{ path: string; sha: string; size?: number; type: string }>;
      truncated: boolean;
    }>(`/repos/${fullName}/git/trees/${encodeURIComponent(ref)}?recursive=1`, signal);

    return {
      entries: data.tree
        .filter((entry) => entry.type === "blob")
        .map((entry) => ({
          path: entry.path,
          sha: entry.sha,
          size: entry.size ?? 0,
          type: "blob" as const,
        })),
      truncated: data.truncated,
    };
  }

  /** Raw file content. Returns null for anything that is not UTF-8 text. */
  async getBlobContent(
    fullName: string,
    sha: string,
    signal?: AbortSignal,
  ): Promise<string | null> {
    const blob = await this.request<{ content: string; encoding: string }>(
      `/repos/${fullName}/git/blobs/${sha}`,
      signal,
    );

    if (blob.encoding !== "base64") return null;

    const buffer = Buffer.from(blob.content, "base64");

    // Binary files reach here despite extension filtering (an .md that is
    // actually a compiled artefact); embedding them would waste API calls.
    if (buffer.subarray(0, 8192).includes(0)) return null;

    return buffer.toString("utf8");
  }

  async getLatestCommitSha(fullName: string, branch: string): Promise<string> {
    const data = await this.request<{ sha: string }>(
      `/repos/${fullName}/commits/${encodeURIComponent(branch)}`,
    );
    return data.sha;
  }
}

/** OAuth authorisation URL for the configured GitHub App. */
export function buildAuthorizationUrl(state: string): string {
  const config = getConfig();
  if (!config.GITHUB_APP_CLIENT_ID) {
    throw errors.integrationNotConfigured("GitHub", [
      "GITHUB_APP_CLIENT_ID",
      "GITHUB_APP_CLIENT_SECRET",
    ]);
  }

  const params = new URLSearchParams({
    client_id: config.GITHUB_APP_CLIENT_ID,
    state,
    // Read-only. Nexus asks for no write capability at all.
    scope: "read:user repo",
  });

  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

export async function exchangeCodeForToken(code: string): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scope?: string;
}> {
  const config = getConfig();
  if (!config.GITHUB_APP_CLIENT_ID || !config.GITHUB_APP_CLIENT_SECRET) {
    throw errors.integrationNotConfigured("GitHub", [
      "GITHUB_APP_CLIENT_ID",
      "GITHUB_APP_CLIENT_SECRET",
    ]);
  }

  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: config.GITHUB_APP_CLIENT_ID,
      client_secret: config.GITHUB_APP_CLIENT_SECRET,
      code,
    }),
  });

  const data = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
  };

  if (!data.access_token) {
    throw errors.validation(
      data.error_description ?? "GitHub did not return an access token.",
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_in
      ? new Date(Date.now() + data.expires_in * 1000)
      : undefined,
    scope: data.scope,
  };
}
