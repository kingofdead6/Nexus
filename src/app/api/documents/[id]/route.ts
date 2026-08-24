import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";

/** Full document with content, for the source viewer (spec §19). */
export const GET = handler(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const document = await prisma.document.findUnique({
      where: { id },
      select: {
        id: true, workspaceId: true, title: true, status: true,
        sourceType: true, language: true, error: true,
        createdAt: true, updatedAt: true,
        currentVersion: {
          select: { id: true, content: true, charCount: true, version: true, metadata: true },
        },
        dataSourceItem: {
          select: {
            path: true, webUrl: true, mimeType: true, sizeBytes: true,
            sourceModifiedAt: true, lastSyncedAt: true, skippedReason: true,
            dataSource: { select: { id: true, name: true, type: true } },
          },
        },
        tags: { select: { tag: { select: { id: true, name: true, color: true } } } },
        _count: { select: { chunks: true } },
      },
    });

    if (!document) throw errors.notFound("Document");
    await requireWorkspaceAccess(document.workspaceId);

    return ok({ document });
  },
);

export const DELETE = handler(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const document = await prisma.document.findUnique({
      where: { id },
      select: { workspaceId: true, dataSourceItemId: true },
    });
    if (!document) throw errors.notFound("Document");

    await requireWorkspaceAccess(document.workspaceId, "MEMBER");

    // Removing the source item cascades to the document, its versions,
    // chunks, and embeddings; deleting only the document would leave the
    // item behind and a re-sync would skip it as already known.
    if (document.dataSourceItemId) {
      await prisma.dataSourceItem.delete({ where: { id: document.dataSourceItemId } });
    } else {
      await prisma.document.delete({ where: { id } });
    }

    return ok({ deleted: true });
  },
);
