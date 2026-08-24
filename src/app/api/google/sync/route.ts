import { z } from "zod";
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import {
  syncDriveFolder,
  getDriveAccessToken,
} from "@/lib/connectors/google-drive/sync";
import { touchSourceSync } from "@/lib/sources/service";
import {
  createJob,
  startJob,
  completeJob,
  failJob,
  runDetached,
} from "@/lib/ingestion/jobs/runner";

const bodySchema = z.object({
  workspaceId: z.string().min(1),
  folders: z
    .array(z.object({ id: z.string().min(1), name: z.string().min(1) }))
    .min(1)
    .max(10),
});

/** Indexes the folders the user selected — never the whole Drive (spec §9). */
export const POST = handler(async (request: Request) => {
  const body = bodySchema.parse(await request.json());
  const user = await requireUser();
  const access = await requireWorkspaceAccess(body.workspaceId, "MEMBER");

  const account = await prisma.connectedAccount.findFirst({
    where: { userId: user.id, provider: "GOOGLE_DRIVE" },
    select: { id: true },
  });
  if (!account) throw errors.notFound("A connected Google Drive account");

  const jobIds: string[] = [];

  for (const folder of body.folders) {
    // One source per folder, each with its own sync state.
    const existing = await prisma.dataSource.findFirst({
      where: {
        workspaceId: access.workspaceId,
        type: "GOOGLE_DRIVE",
        name: folder.name,
      },
      select: { id: true },
    });

    const source = existing
      ? await prisma.dataSource.update({
          where: { id: existing.id },
          data: {
            status: "SYNCING",
            connectedAccountId: account.id,
            config: { folderId: folder.id },
          },
        })
      : await prisma.dataSource.create({
          data: {
            workspaceId: access.workspaceId,
            connectedAccountId: account.id,
            type: "GOOGLE_DRIVE",
            name: folder.name,
            status: "SYNCING",
            config: { folderId: folder.id },
          },
        });

    const job = await createJob({
      workspaceId: access.workspaceId,
      type: "SYNC",
      dataSourceId: source.id,
      payload: { folderId: folder.id, folderName: folder.name },
    });
    jobIds.push(job.id);

    runDetached(job.id, async () => {
      await startJob(job.id, `Syncing ${folder.name}`);
      try {
        const result = await syncDriveFolder({
          workspaceId: access.workspaceId,
          dataSourceId: source.id,
          accessToken: await getDriveAccessToken(account.id),
          folderId: folder.id,
          jobId: job.id,
        });
        await completeJob(
          job.id,
          `${result.indexed} indexed, ${result.unchanged} unchanged, ${result.skipped} skipped`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Sync failed";
        await touchSourceSync(source.id, "ERROR", message);
        await failJob(job.id, message);
      }
    });
  }

  return ok({ jobIds });
});
