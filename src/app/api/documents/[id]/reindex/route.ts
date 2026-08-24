import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import { ingestItem } from "@/lib/ingestion/pipeline";
import { createJob, startJob, completeJob, runDetached } from "@/lib/ingestion/jobs/runner";

/**
 * Re-index a document from its stored text (spec §17).
 *
 * Uses the last extracted content rather than refetching from the source:
 * this exists to re-chunk and re-embed after a settings or model change. A
 * content refresh is a source sync, which is a different operation.
 */
export const POST = handler(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const document = await prisma.document.findUnique({
      where: { id },
      select: {
        workspaceId: true, title: true, sourceType: true,
        currentVersion: { select: { content: true } },
        dataSourceItem: {
          select: { id: true, externalId: true, dataSourceId: true, path: true },
        },
      },
    });

    if (!document) throw errors.notFound("Document");
    await requireWorkspaceAccess(document.workspaceId, "MEMBER");

    if (!document.currentVersion || !document.dataSourceItem) {
      throw errors.validation(
        "This document has no stored content to re-index. Sync its source instead.",
      );
    }

    const item = document.dataSourceItem;
    const content = document.currentVersion.content;

    // Clear the hash so the pipeline treats this as changed and redoes the work.
    await prisma.dataSourceItem.update({
      where: { id: item.id },
      data: { contentHash: null },
    });

    const job = await createJob({
      workspaceId: document.workspaceId,
      type: "INGESTION",
      dataSourceId: item.dataSourceId,
      totalUnits: 1,
      payload: { documentId: id, reindex: true },
    });

    runDetached(job.id, async () => {
      await startJob(job.id, `Re-indexing ${document.title}`);
      await ingestItem({
        workspaceId: document.workspaceId,
        dataSourceId: item.dataSourceId,
        externalId: item.externalId,
        title: document.title,
        content,
        sourceType: document.sourceType,
        path: item.path ?? undefined,
      });
      await completeJob(job.id);
    });

    return ok({ jobId: job.id });
  },
);
