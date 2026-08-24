import { getConfig } from "@/lib/config";
import { errors } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";

/**
 * Google Drive client (spec §9).
 *
 * Read-only: the requested scope is drive.readonly and no method here writes.
 * Google-native documents are exported to text before chunking, since their
 * stored form is not text at all.
 */

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const OAUTH_TOKEN = "https://oauth2.googleapis.com/token";

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: number;
  webViewLink?: string;
  parents?: string[];
  isFolder: boolean;
}

/** Google-native types and the format each exports to. */
const EXPORT_FORMATS: Record<string, { mimeType: string; extension: string }> = {
  "application/vnd.google-apps.document": {
    mimeType: "text/markdown",
    extension: "md",
  },
  "application/vnd.google-apps.spreadsheet": {
    mimeType: "text/csv",
    extension: "csv",
  },
  "application/vnd.google-apps.presentation": {
    mimeType: "text/plain",
    extension: "txt",
  },
};

/** Binary types Nexus can extract from directly. */
const DOWNLOADABLE = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "text/html",
]);

export function isIndexable(mimeType: string): boolean {
  return mimeType in EXPORT_FORMATS || DOWNLOADABLE.has(mimeType);
}

export function isFolder(mimeType: string): boolean {
  return mimeType === "application/vnd.google-apps.folder";
}

/** The filename Nexus should use, with an extension the extractor recognises. */
export function resolveFileName(name: string, mimeType: string): string {
  const exportFormat = EXPORT_FORMATS[mimeType];
  if (exportFormat && !name.toLowerCase().endsWith(`.${exportFormat.extension}`)) {
    return `${name}.${exportFormat.extension}`;
  }

  if (mimeType === "application/pdf" && !name.toLowerCase().endsWith(".pdf")) {
    return `${name}.pdf`;
  }

  return name;
}

export class GoogleDriveClient {
  constructor(private readonly accessToken: string) {}

  private async request<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await fetch(`${DRIVE_API}${path}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      signal,
    });

    if (response.ok) return (await response.json()) as T;

    if (response.status === 401) {
      throw errors.integrationNotConfigured("Google Drive", [
        "a valid access token — reconnect Drive",
      ]);
    }
    if (response.status === 403 || response.status === 429) {
      throw errors.rateLimited(60);
    }
    if (response.status === 404) throw errors.notFound("The Drive file");

    logger.error("drive.request_failed", { status: response.status });
    throw errors.internal(new Error(`Drive returned ${response.status}`));
  }

  async getUser(): Promise<{ email: string; name: string }> {
    const data = await this.request<{
      user: { emailAddress: string; displayName: string };
    }>("/about?fields=user(emailAddress,displayName)");
    return { email: data.user.emailAddress, name: data.user.displayName };
  }

  /** Lists children of a folder, or the Drive root when no id is given. */
  async listFiles(
    folderId = "root",
    signal?: AbortSignal,
  ): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q: `'${folderId}' in parents and trashed = false`,
        fields:
          "nextPageToken, files(id,name,mimeType,modifiedTime,size,webViewLink,parents)",
        pageSize: "200",
        orderBy: "folder,name",
        ...(pageToken ? { pageToken } : {}),
      });

      const data = await this.request<{
        files: Array<{
          id: string;
          name: string;
          mimeType: string;
          modifiedTime: string;
          size?: string;
          webViewLink?: string;
          parents?: string[];
        }>;
        nextPageToken?: string;
      }>(`/files?${params.toString()}`, signal);

      files.push(
        ...data.files.map((file) => ({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          modifiedTime: file.modifiedTime,
          size: file.size ? Number(file.size) : undefined,
          webViewLink: file.webViewLink,
          parents: file.parents,
          isFolder: isFolder(file.mimeType),
        })),
      );

      pageToken = data.nextPageToken;
    } while (pageToken);

    return files;
  }

  /** Every indexable file under a folder, walking subfolders. */
  async listFilesRecursive(
    folderId: string,
    signal?: AbortSignal,
    depth = 0,
  ): Promise<DriveFile[]> {
    // Bounded so a cyclic or pathological hierarchy cannot recurse forever.
    if (depth > 8) return [];

    const entries = await this.listFiles(folderId, signal);
    const files = entries.filter((entry) => !entry.isFolder);

    for (const folder of entries.filter((entry) => entry.isFolder)) {
      files.push(...(await this.listFilesRecursive(folder.id, signal, depth + 1)));
    }

    return files;
  }

  /**
   * Fetches file content, exporting Google-native documents to text.
   * Returns null for a type Nexus cannot read.
   */
  async getFileContent(
    fileId: string,
    mimeType: string,
    signal?: AbortSignal,
  ): Promise<Buffer | null> {
    const exportFormat = EXPORT_FORMATS[mimeType];

    const url = exportFormat
      ? `${DRIVE_API}/files/${fileId}/export?mimeType=${encodeURIComponent(exportFormat.mimeType)}`
      : DOWNLOADABLE.has(mimeType)
        ? `${DRIVE_API}/files/${fileId}?alt=media`
        : null;

    if (!url) return null;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      signal,
    });

    if (!response.ok) {
      logger.warn("drive.download_failed", { status: response.status, fileId });
      return null;
    }

    return Buffer.from(await response.arrayBuffer());
  }
}

export function buildAuthorizationUrl(state: string): string {
  const config = getConfig();
  if (!config.GOOGLE_CLIENT_ID) {
    throw errors.integrationNotConfigured("Google Drive", [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
    ]);
  }

  const params = new URLSearchParams({
    client_id: config.GOOGLE_CLIENT_ID,
    redirect_uri:
      config.GOOGLE_REDIRECT_URI ??
      `${config.AUTH_URL ?? "http://localhost:3000"}/api/google/callback`,
    response_type: "code",
    // Read-only, and only Drive.
    scope: "https://www.googleapis.com/auth/drive.readonly",
    access_type: "offline",
    // Forces a refresh token even on reconnection; without it Google omits it
    // on subsequent grants and the connection silently expires.
    prompt: "consent",
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCodeForToken(code: string): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scope?: string;
}> {
  const config = getConfig();
  if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
    throw errors.integrationNotConfigured("Google Drive", [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
    ]);
  }

  const response = await fetch(OAUTH_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.GOOGLE_CLIENT_ID,
      client_secret: config.GOOGLE_CLIENT_SECRET,
      redirect_uri:
        config.GOOGLE_REDIRECT_URI ??
        `${config.AUTH_URL ?? "http://localhost:3000"}/api/google/callback`,
      grant_type: "authorization_code",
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
      data.error_description ?? "Google did not return an access token.",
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

/**
 * Refreshes an expired access token.
 *
 * Drive tokens last an hour, so a sync started later than that would fail
 * without this.
 */
export async function refreshAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresAt?: Date;
}> {
  const config = getConfig();

  const response = await fetch(OAUTH_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.GOOGLE_CLIENT_ID!,
      client_secret: config.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token",
    }),
  });

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw errors.validation(
      "Your Google Drive connection expired. Reconnect it to continue syncing.",
    );
  }

  return {
    accessToken: data.access_token,
    expiresAt: data.expires_in
      ? new Date(Date.now() + data.expires_in * 1000)
      : undefined,
  };
}
