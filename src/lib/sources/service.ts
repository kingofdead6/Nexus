import type { SourceType } from "@prisma/client";
import { prisma } from "@/lib/db/client";

/**
 * Data source application service.
 *
 * Each workspace gets at most one source per type for uploads and URLs; a
 * GitHub or Drive connection may create several (one per connected account).
 */

export async function getOrCreateUploadSource(workspaceId: string) {
  const existing = await prisma.dataSource.findFirst({
    where: { workspaceId, type: "UPLOAD" },
  });
  if (existing) return existing;

  return prisma.dataSource.create({
    data: {
      workspaceId,
      type: "UPLOAD",
      name: "Uploads",
      status: "HEALTHY",
    },
  });
}

export async function listSources(workspaceId: string) {
  return prisma.dataSource.findMany({
    where: { workspaceId },
    orderBy: [{ type: "asc" }, { createdAt: "asc" }],
    include: {
      _count: { select: { items: true } },
      connectedAccount: { select: { provider: true, metadata: true } },
    },
  });
}

export async function getSourceStats(dataSourceId: string) {
  const [items, indexed, skipped, failed, chunks] = await Promise.all([
    prisma.dataSourceItem.count({ where: { dataSourceId } }),
    prisma.document.count({
      where: { dataSourceItem: { dataSourceId }, status: "INDEXED" },
    }),
    prisma.document.count({
      where: { dataSourceItem: { dataSourceId }, status: "SKIPPED" },
    }),
    prisma.document.count({
      where: { dataSourceItem: { dataSourceId }, status: "FAILED" },
    }),
    prisma.documentChunk.count({
      where: { document: { dataSourceItem: { dataSourceId } } },
    }),
  ]);

  return { items, indexed, skipped, failed, chunks };
}

export async function touchSourceSync(
  dataSourceId: string,
  status: "HEALTHY" | "ERROR" | "SYNCING",
  statusMessage?: string,
) {
  return prisma.dataSource.update({
    where: { id: dataSourceId },
    data: {
      status,
      statusMessage: statusMessage ?? null,
      ...(status === "HEALTHY" ? { lastSyncedAt: new Date() } : {}),
    },
  });
}

/**
 * Deletes a source (spec §35).
 *
 * Credentials are always removed. Indexed content is kept or deleted
 * according to the caller's choice, which the UI asks about explicitly.
 */
export async function disconnectSource(
  dataSourceId: string,
  options: { deleteIndexedData: boolean },
) {
  const source = await prisma.dataSource.findUniqueOrThrow({
    where: { id: dataSourceId },
    select: { connectedAccountId: true, workspaceId: true },
  });

  if (options.deleteIndexedData) {
    // Cascades through items → documents → versions → chunks → embeddings.
    await prisma.dataSource.delete({ where: { id: dataSourceId } });
  } else {
    // Keep the snapshot but sever the credential link, so nothing can be
    // fetched from the provider again.
    await prisma.dataSource.update({
      where: { id: dataSourceId },
      data: {
        status: "DISCONNECTED",
        statusMessage: "Disconnected — indexed content kept",
        connectedAccountId: null,
      },
    });
  }

  // Credentials are never retained after a disconnect (spec §35).
  if (source.connectedAccountId) {
    const stillUsed = await prisma.dataSource.count({
      where: { connectedAccountId: source.connectedAccountId },
    });
    if (stillUsed === 0) {
      await prisma.connectedAccount.delete({
        where: { id: source.connectedAccountId },
      });
    }
  }
}

export const SOURCE_LABELS: Record<SourceType, string> = {
  UPLOAD: "Uploads",
  GITHUB: "GitHub",
  GOOGLE_DRIVE: "Google Drive",
  URL: "URL",
};
