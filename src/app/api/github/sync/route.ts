import { z } from "zod";
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import { syncRepository, getAccessToken } from "@/lib/connectors/github/sync";
import { touchSourceSync } from "@/lib/sources/service";
import {
  createJob, startJob, completeJob, failJob, runDetached,
} from "@/lib/ingestion/jobs/runner";

const bodySchema = z.object({
  workspaceId: z.string().min(1),
  repositories: z
    .array(z.object({ fullName: z.string().min(1), branch: z.string().min(1) }))
    .min(1)
    .max(20),
});

/** Indexes the repositories the user selected — never all of them (spec §6). */
export const POST = handler(async (request: Request) => {
  const body = bodySchema.parse(await request.json());
  const user = await requireUser();
  const access = await requireWorkspaceAccess(body.workspaceId, "MEMBER");

  const account = await prisma.connectedAccount.findFirst({
    where: { userId: user.id, provider: "GITHUB" },
    select: { id: true },
  });
  if (!account) throw errors.notFound("A connected GitHub account");

  const jobIds: string[] = [];

  for (const repository of body.repositories) {
    // One source per repository, so each keeps its own sync state and can be
    // disconnected independently. There is no unique constraint on
    // (workspace, type, name), so this is a find-then-write rather than an
    // upsert with a synthetic key.
    const existing = await prisma.dataSource.findFirst({
      where: {
        workspaceId: access.workspaceId,
        type: "GITHUB",
        name: repository.fullName,
      },
      select: { id: true },
    });

    const source = existing
      ? await prisma.dataSource.update({
          where: { id: existing.id },
          data: {
            status: "SYNCING",
            connectedAccountId: account.id,
            config: { branch: repository.branch },
          },
        })
      : await prisma.dataSource.create({
          data: {
            workspaceId: access.workspaceId,
            connectedAccountId: account.id,
            type: "GITHUB",
            name: repository.fullName,
            status: "SYNCING",
            config: { branch: repository.branch },
          },
        });

    const job = await createJob({
      workspaceId: access.workspaceId,
      type: "SYNC",
      dataSourceId: source.id,
      payload: { repository: repository.fullName, branch: repository.branch },
    });
    jobIds.push(job.id);

    runDetached(job.id, async () => {
      await startJob(job.id, `Syncing ${repository.fullName}`);
      try {
        const token = await getAccessToken(account.id);
        const result = await syncRepository({
          workspaceId: access.workspaceId,
          dataSourceId: source.id,
          accessToken: token,
          repository: { fullName: repository.fullName, branch: repository.branch },
          jobId: job.id,
        });
        await completeJob(
          job.id,
          `${result.indexed} indexed, ${result.unchanged} unchanged, ${result.skipped} skipped`,
        );
      } catch (error) {
        await touchSourceSync(
          source.id, "ERROR",
          error instanceof Error ? error.message : "Sync failed",
        );
        await failJob(
          job.id,
          error instanceof Error ? error.message : "Sync failed",
        );
      }
    });
  }

  return ok({ jobIds });
});
