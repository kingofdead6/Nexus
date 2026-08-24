import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { errors } from "@/lib/errors";
import { handler, ok } from "@/lib/api/respond";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getOrCreateUploadSource, touchSourceSync } from "@/lib/sources/service";
import { ingestItem } from "@/lib/ingestion/pipeline";
import { isSupported, getExtension } from "@/lib/ingestion/extraction/types";
import { createJob, startJob, reportProgress, completeJob, runDetached } from "@/lib/ingestion/jobs/runner";
import { prisma } from "@/lib/db/client";
import { getProviderForUser } from "@/lib/ai/factory";

/**
 * File upload (spec §5).
 *
 * Files are validated and recorded synchronously so the client immediately
 * gets document ids to track, then processed detached from this request —
 * embedding a large PDF must not hold the connection open.
 */

export const maxDuration = 60;

const bodySchema = z.object({ workspaceId: z.string().min(1) });

export const POST = handler(async (request: Request) => {
  const formData = await request.formData();

  const parsed = bodySchema.safeParse({
    workspaceId: formData.get("workspaceId"),
  });
  if (!parsed.success) throw errors.validation("A workspace is required.");

  const access = await requireWorkspaceAccess(parsed.data.workspaceId, "MEMBER");
  const config = getConfig();

  enforceRateLimit(
    `upload:${access.userId}`,
    config.RATE_LIMIT_INGEST_PER_MINUTE,
  );

  const files = formData.getAll("files").filter((f): f is File => f instanceof File);

  if (files.length === 0) throw errors.validation("No files were provided.");
  if (files.length > 25) {
    throw errors.validation("Upload at most 25 files at a time.");
  }

  const source = await getOrCreateUploadSource(access.workspaceId);

  // Validate everything before ingesting any of it, so a rejected file is
  // reported immediately rather than after a partial run.
  const accepted: Array<{ file: File; buffer: Buffer }> = [];
  const rejected: Array<{ name: string; reason: string }> = [];

  for (const file of files) {
    if (file.size === 0) {
      rejected.push({ name: file.name, reason: "File is empty" });
      continue;
    }
    if (file.size > config.MAX_UPLOAD_BYTES) {
      const limitMb = Math.round(config.MAX_UPLOAD_BYTES / 1024 / 1024);
      rejected.push({
        name: file.name,
        reason: `Larger than the ${limitMb} MB limit`,
      });
      continue;
    }
    if (!isSupported(file.name)) {
      const ext = getExtension(file.name);
      rejected.push({
        name: file.name,
        reason: ext ? `.${ext} files are not supported` : "Unrecognised file type",
      });
      continue;
    }

    accepted.push({ file, buffer: Buffer.from(await file.arrayBuffer()) });
  }

  if (accepted.length === 0) {
    return ok({ documents: [], rejected, jobId: null });
  }

  // Create placeholder documents up front so the client can poll status
  // immediately, before any extraction has happened.
  const documents = await Promise.all(
    accepted.map(async ({ file }) => {
      const item = await prisma.dataSourceItem.upsert({
        where: {
          dataSourceId_externalId: {
            dataSourceId: source.id,
            externalId: file.name,
          },
        },
        create: {
          dataSourceId: source.id,
          externalId: file.name,
          title: file.name,
          path: file.name,
          mimeType: file.type || undefined,
          sizeBytes: file.size,
        },
        update: { sizeBytes: file.size },
      });

      const document = await prisma.document.upsert({
        where: { dataSourceItemId: item.id },
        create: {
          workspaceId: access.workspaceId,
          dataSourceItemId: item.id,
          title: file.name,
          sourceType: "UPLOAD",
          status: "PENDING",
        },
        update: { status: "PENDING", error: null },
      });

      return { id: document.id, title: document.title, status: document.status };
    }),
  );

  // Resolved before the job starts so a missing token fails here, where the
  // user sees it, rather than silently inside a detached job.
  const provider = await getProviderForUser(access.userId);

  const job = await createJob({
    workspaceId: access.workspaceId,
    type: "INGESTION",
    dataSourceId: source.id,
    totalUnits: accepted.length,
    payload: { fileCount: accepted.length },
  });

  runDetached(job.id, async () => {
    await startJob(job.id, "Processing files");
    await touchSourceSync(source.id, "SYNCING");

    let completed = 0;
    for (const { file, buffer } of accepted) {
      await reportProgress(job.id, {
        stage: `Processing ${file.name}`,
        completed,
        total: accepted.length,
      });

      await ingestItem({
        workspaceId: access.workspaceId,
        dataSourceId: source.id,
        externalId: file.name,
        title: file.name,
        content: buffer,
        sourceType: "UPLOAD",
        path: file.name,
        mimeType: file.type || undefined,
        sizeBytes: file.size,
        provider,
      });

      completed += 1;
    }

    await reportProgress(job.id, {
      stage: "Done",
      completed,
      total: accepted.length,
    });
    await completeJob(job.id);
    await touchSourceSync(source.id, "HEALTHY");
  });

  return ok({ documents, rejected, jobId: job.id });
});
