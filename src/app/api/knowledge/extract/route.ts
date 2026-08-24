import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { getProviderForUser } from "@/lib/ai/factory";
import { extractWorkspaceEntities } from "@/lib/knowledge/entities";
import {
  createJob, startJob, reportProgress, completeJob, runDetached,
} from "@/lib/ingestion/jobs/runner";

const bodySchema = z.object({ workspaceId: z.string().min(1) });

/** Kicks off concept extraction across the workspace, as a background job. */
export const POST = handler(async (request: Request) => {
  const body = bodySchema.parse(await request.json());
  const access = await requireWorkspaceAccess(body.workspaceId, "MEMBER");

  const provider = await getProviderForUser(access.userId);

  const job = await createJob({
    workspaceId: access.workspaceId,
    type: "ENTITY_EXTRACTION",
  });

  runDetached(job.id, async () => {
    await startJob(job.id, "Extracting concepts");
    const result = await extractWorkspaceEntities(access.workspaceId, {
      provider,
      onProgress: async (done, total) => {
        await reportProgress(job.id, {
          stage: `Analysing documents`, completed: done, total,
        });
      },
    });
    await completeJob(job.id, `${result.entities} concepts from ${result.processed} documents`);
  });

  return ok({ jobId: job.id });
});
