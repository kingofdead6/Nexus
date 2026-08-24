import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/observability/logger";
import { decryptSecret } from "@/lib/security/crypto";
import { ingestItem } from "@/lib/ingestion/pipeline";
import { touchSourceSync } from "@/lib/sources/service";
import { reportProgress } from "@/lib/ingestion/jobs/runner";
import { GitHubClient } from "./client";
import { shouldIndexFile, DEFAULT_IGNORE_PATTERNS } from "./filters";

/**
 * Repository ingestion (spec §7).
 *
 * Walks the tree at a ref, filters, and ingests each file through the shared
 * pipeline — so secret detection, code-aware chunking, and content hashing all
 * apply exactly as they do for uploads. The connector contributes fetching and
 * filtering only; it knows nothing about embeddings.
 */

export interface RepositoryConfig {
  fullName: string;
  branch: string;
  ignorePatterns?: string[];
}

export interface SyncResult {
  discovered: number;
  indexed: number;
  unchanged: number;
  skipped: number;
  failed: number;
  truncated: boolean;
}

export async function syncRepository(params: {
  workspaceId: string;
  dataSourceId: string;
  accessToken: string;
  repository: RepositoryConfig;
  jobId?: string;
  signal?: AbortSignal;
}): Promise<SyncResult> {
  const { workspaceId, dataSourceId, repository, jobId, signal } = params;
  const log = logger.child({ workspaceId, repository: repository.fullName });

  const client = new GitHubClient(params.accessToken);

  const result: SyncResult = {
    discovered: 0,
    indexed: 0,
    unchanged: 0,
    skipped: 0,
    failed: 0,
    truncated: false,
  };

  if (jobId) {
    await reportProgress(jobId, { stage: "Scanning repository", completed: 0 });
  }

  const { entries, truncated } = await client.listTree(
    repository.fullName,
    repository.branch,
    signal,
  );
  result.truncated = truncated;

  if (truncated) {
    // Better to say so than to silently index a partial repository.
    log.warn("github.tree_truncated", { count: entries.length });
  }

  const candidates = entries.filter((entry) => {
    const decision = shouldIndexFile(entry.path, entry.size, {
      ignorePatterns: repository.ignorePatterns ?? DEFAULT_IGNORE_PATTERNS,
    });
    if (!decision.include) result.skipped++;
    return decision.include;
  });

  result.discovered = candidates.length;

  if (jobId) {
    await reportProgress(jobId, {
      stage: `${candidates.length} files to index`,
      completed: 0,
      total: candidates.length,
    });
  }

  for (const [index, entry] of candidates.entries()) {
    if (signal?.aborted) break;

    try {
      // The blob sha is content-addressed: if it has not changed, GitHub gives
      // the same sha, so we can skip the fetch entirely — no API call, no
      // embedding (spec §39).
      const existing = await prisma.dataSourceItem.findUnique({
        where: {
          dataSourceId_externalId: {
            dataSourceId,
            externalId: `${repository.fullName}:${entry.path}`,
          },
        },
        select: { metadata: true, document: { select: { status: true } } },
      });

      const previousSha =
        existing?.metadata &&
        typeof existing.metadata === "object" &&
        "sha" in existing.metadata
          ? String((existing.metadata as Record<string, unknown>).sha)
          : null;

      if (previousSha === entry.sha && existing?.document?.status === "INDEXED") {
        result.unchanged++;
        continue;
      }

      const content = await client.getBlobContent(
        repository.fullName,
        entry.sha,
        signal,
      );

      if (content === null) {
        result.skipped++;
        continue;
      }

      const outcome = await ingestItem({
        workspaceId,
        dataSourceId,
        externalId: `${repository.fullName}:${entry.path}`,
        title: entry.path.split("/").pop() ?? entry.path,
        content,
        sourceType: "GITHUB",
        path: entry.path,
        sizeBytes: entry.size,
        webUrl: `https://github.com/${repository.fullName}/blob/${repository.branch}/${entry.path}`,
        metadata: {
          sha: entry.sha,
          repository: repository.fullName,
          branch: repository.branch,
        },
      });

      if (outcome.status === "INDEXED") result.indexed++;
      else if (outcome.status === "UNCHANGED") result.unchanged++;
      else if (outcome.status === "SKIPPED") result.skipped++;
      else result.failed++;
    } catch (error) {
      // One unreadable file must not abort a 200-file sync.
      result.failed++;
      log.warn("github.file_failed", { path: entry.path, error });
    }

    if (jobId && index % 5 === 0) {
      await reportProgress(jobId, {
        stage: `Indexing ${entry.path}`,
        completed: index + 1,
        total: candidates.length,
      });
    }
  }

  await touchSourceSync(dataSourceId, "HEALTHY");

  log.info("github.sync_complete", { ...result });
  return result;
}

/** Decrypts a stored token for a connected account. */
export async function getAccessToken(connectedAccountId: string): Promise<string> {
  const account = await prisma.connectedAccount.findUniqueOrThrow({
    where: { id: connectedAccountId },
    select: { accessTokenEncrypted: true },
  });

  if (!account.accessTokenEncrypted) {
    throw new Error("This connection has no stored credentials. Reconnect it.");
  }

  return decryptSecret(account.accessTokenEncrypted);
}
