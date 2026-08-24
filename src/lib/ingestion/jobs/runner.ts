import type { JobType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/observability/logger";

/**
 * Database-backed job system (spec §11).
 *
 * Jobs run in-process, detached from the request that created them, so a
 * large repository sync does not block an HTTP response. Progress is written
 * to the database as real counters, which is what the UI polls.
 *
 * Deliberately not Redis/BullMQ yet: for a self-hosted single-node install
 * that would be infrastructure to run for no benefit. The interface here —
 * create, claim, progress, finish — is the same one a queue would expose, so
 * swapping the backend later does not change callers.
 */

export interface JobProgress {
  stage: string;
  completed?: number;
  total?: number;
}

export async function createJob(params: {
  workspaceId: string;
  type: JobType;
  dataSourceId?: string;
  payload?: Record<string, unknown>;
  totalUnits?: number;
}) {
  return prisma.job.create({
    data: {
      workspaceId: params.workspaceId,
      type: params.type,
      dataSourceId: params.dataSourceId,
      payload: params.payload as Prisma.InputJsonValue,
      totalUnits: params.totalUnits,
      status: "QUEUED",
    },
  });
}

export async function startJob(jobId: string, stage: string) {
  return prisma.job.update({
    where: { id: jobId },
    data: {
      status: "RUNNING",
      startedAt: new Date(),
      currentStage: stage,
      attempts: { increment: 1 },
    },
  });
}

export async function reportProgress(jobId: string, progress: JobProgress) {
  await prisma.job.update({
    where: { id: jobId },
    data: {
      currentStage: progress.stage,
      ...(progress.completed !== undefined
        ? { completedUnits: progress.completed }
        : {}),
      ...(progress.total !== undefined ? { totalUnits: progress.total } : {}),
    },
  });
}

export async function completeJob(jobId: string, stage = "Done") {
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: "COMPLETED",
      finishedAt: new Date(),
      currentStage: stage,
    },
  });
}

export async function failJob(jobId: string, error: string) {
  await prisma.job.update({
    where: { id: jobId },
    data: { status: "FAILED", finishedAt: new Date(), error },
  });
}

/**
 * Runs work detached from the caller.
 *
 * The promise is deliberately not awaited by the request handler. Failures are
 * caught and recorded on the job rather than becoming an unhandled rejection
 * that could take down the process.
 */
export function runDetached(
  jobId: string,
  work: () => Promise<void>,
): void {
  void (async () => {
    try {
      await work();
    } catch (error) {
      logger.error("job.crashed", { jobId, error });
      await failJob(
        jobId,
        error instanceof Error ? error.message : "Unknown error",
      ).catch(() => {
        // The job row may be gone if its workspace was deleted mid-run.
      });
    }
  })();
}

/**
 * Marks jobs abandoned by a server restart as failed.
 *
 * Without this, a process crash leaves jobs RUNNING forever and the UI shows
 * a sync that never finishes.
 */
export async function reconcileStaleJobs(olderThanMinutes = 30): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);

  const { count } = await prisma.job.updateMany({
    where: { status: "RUNNING", updatedAt: { lt: cutoff } },
    data: {
      status: "FAILED",
      error: "Interrupted — the server restarted while this job was running.",
      finishedAt: new Date(),
    },
  });

  if (count > 0) logger.warn("job.stale_reconciled", { count });
  return count;
}
