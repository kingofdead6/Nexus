import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/observability/logger";

/**
 * Orphaned workspace cleanup.
 *
 * Deleting a user cascades to WorkspaceMember but not to Workspace — a
 * workspace can legitimately outlive one member when others remain. But a
 * workspace with NO members is unreachable and still holds documents,
 * embeddings, and conversations, which is both a storage leak and a data
 * retention problem.
 *
 * Called after user deletion rather than on a schedule, so the removal is
 * prompt and tied to the event that caused it.
 */
export async function deleteOrphanedWorkspaces(): Promise<number> {
  const orphans = await prisma.workspace.findMany({
    where: { members: { none: {} } },
    select: { id: true },
  });

  if (orphans.length === 0) return 0;

  const { count } = await prisma.workspace.deleteMany({
    where: { id: { in: orphans.map((w) => w.id) } },
  });

  logger.info("workspace.orphans_removed", { count });
  return count;
}

/**
 * Deletes a user and everything that becomes unreachable as a result.
 *
 * Run as one transaction so a failure cannot leave a half-deleted account
 * with live credentials attached.
 */
export async function deleteUserAndOrphans(userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Workspaces where this user is the only member die with them; ones with
    // other members survive.
    const soleMemberships = await tx.workspaceMember.findMany({
      where: {
        userId,
        workspace: { members: { every: { userId } } },
      },
      select: { workspaceId: true },
    });

    await tx.user.delete({ where: { id: userId } });

    if (soleMemberships.length > 0) {
      await tx.workspace.deleteMany({
        where: { id: { in: soleMemberships.map((m) => m.workspaceId) } },
      });
    }

    logger.info("user.deleted", {
      userId,
      workspacesRemoved: soleMemberships.length,
    });
  });
}
