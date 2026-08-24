import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";

/** Progress for one job, polled by the upload UI. */
export const GET = handler(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const job = await prisma.job.findUnique({
      where: { id },
      select: {
        id: true, workspaceId: true, type: true, status: true,
        currentStage: true, totalUnits: true, completedUnits: true,
        error: true, startedAt: true, finishedAt: true,
      },
    });

    if (!job) throw errors.notFound("Job");
    // Authorize against the job's workspace, never the caller's claim.
    await requireWorkspaceAccess(job.workspaceId);

    return ok({ job });
  },
);
