import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/observability/logger";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { ingestItem } from "@/lib/ingestion/pipeline";
import { touchSourceSync } from "@/lib/sources/service";
import { reportProgress } from "@/lib/ingestion/jobs/runner";
import {
  GoogleDriveClient, isIndexable, refreshAccessToken, resolveFileName,
} from "./client";

/** Drive folder ingestion (spec §9), sharing the pipeline used by uploads. */

export interface DriveSyncResult {
  discovered: number;
  indexed: number;
  unchanged: number;
  skipped: number;
  failed: number;
}

export async function syncDriveFolder(params: {
  workspaceId: string;
  dataSourceId: string;
  accessToken: string;
  folderId: string;
  jobId?: string;
  signal?: AbortSignal;
}): Promise<DriveSyncResult> {
  const { workspaceId, dataSourceId, folderId, jobId, signal } = params;
  const log = logger.child({ workspaceId, folderId });

  const client = new GoogleDriveClient(params.accessToken);
  const result: DriveSyncResult = {
    discovered: 0, indexed: 0, unchanged: 0, skipped: 0, failed: 0,
  };

  if (jobId) await reportProgress(jobId, { stage: "Listing Drive files", completed: 0 });

  const all = await client.listFilesRecursive(folderId, signal);
  const candidates = all.filter((file) => {
    if (!isIndexable(file.mimeType)) { result.skipped++; return false; }
    return true;
  });
  result.discovered = candidates.length;

  if (jobId) {
    await reportProgress(jobId, {
      stage: `${candidates.length} files to index`,
      completed: 0, total: candidates.length,
    });
  }

  for (const [index, file] of candidates.entries()) {
    if (signal?.aborted) break;

    try {
      // Drive reports modifiedTime, so an untouched file needs no download
      // and no embedding (spec §10, §39).
      const existing = await prisma.dataSourceItem.findUnique({
        where: { dataSourceId_externalId: { dataSourceId, externalId: file.id } },
        select: { sourceModifiedAt: true, document: { select: { status: true } } },
      });

      const modifiedAt = new Date(file.modifiedTime);
      if (
        existing?.sourceModifiedAt &&
        existing.sourceModifiedAt.getTime() === modifiedAt.getTime() &&
        existing.document?.status === "INDEXED"
      ) {
        result.unchanged++;
        continue;
      }

      const content = await client.getFileContent(file.id, file.mimeType, signal);
      if (!content) { result.skipped++; continue; }

      const outcome = await ingestItem({
        workspaceId,
        dataSourceId,
        externalId: file.id,
        title: file.name,
        content,
        sourceType: "GOOGLE_DRIVE",
        // The resolved name carries an extension the extractor recognises,
        // which a Google-native document does not have on its own.
        path: resolveFileName(file.name, file.mimeType),
        mimeType: file.mimeType,
        sizeBytes: file.size,
        webUrl: file.webViewLink,
        sourceModifiedAt: modifiedAt,
        metadata: { driveId: file.id, mimeType: file.mimeType },
      });

      if (outcome.status === "INDEXED") result.indexed++;
      else if (outcome.status === "UNCHANGED") result.unchanged++;
      else if (outcome.status === "SKIPPED") result.skipped++;
      else result.failed++;
    } catch (error) {
      result.failed++;
      log.warn("drive.file_failed", { fileId: file.id, error });
    }

    if (jobId && index % 5 === 0) {
      await reportProgress(jobId, {
        stage: `Indexing ${file.name}`,
        completed: index + 1, total: candidates.length,
      });
    }
  }

  await touchSourceSync(dataSourceId, "HEALTHY");
  log.info("drive.sync_complete", { ...result });
  return result;
}

/**
 * Returns a usable access token, refreshing it when expired.
 * The refreshed token is written back encrypted.
 */
export async function getDriveAccessToken(connectedAccountId: string): Promise<string> {
  const account = await prisma.connectedAccount.findUniqueOrThrow({
    where: { id: connectedAccountId },
    select: { accessTokenEncrypted: true, refreshTokenEncrypted: true, expiresAt: true },
  });

  if (!account.accessTokenEncrypted) {
    throw new Error("This connection has no stored credentials. Reconnect it.");
  }

  // Refresh a minute early rather than racing the expiry mid-sync.
  const expiringSoon =
    account.expiresAt && account.expiresAt.getTime() - Date.now() < 60_000;

  if (expiringSoon && account.refreshTokenEncrypted) {
    const refreshed = await refreshAccessToken(
      decryptSecret(account.refreshTokenEncrypted),
    );
    await prisma.connectedAccount.update({
      where: { id: connectedAccountId },
      data: {
        accessTokenEncrypted: encryptSecret(refreshed.accessToken),
        expiresAt: refreshed.expiresAt,
      },
    });
    return refreshed.accessToken;
  }

  return decryptSecret(account.accessTokenEncrypted);
}
