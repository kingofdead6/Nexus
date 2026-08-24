import { cache } from "react";
import { auth } from "./config";
import { prisma } from "@/lib/db/client";
import { errors } from "@/lib/errors";

/**
 * Session and authorization helpers (spec §23).
 *
 * Every data path goes through requireWorkspaceAccess. Workspace isolation is
 * not a filter applied hopefully at the query site — it is a membership check
 * that throws, so forgetting it fails loudly rather than leaking.
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

/** Deduplicated per request, so multiple components share one lookup. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;

  return {
    id: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? null,
    image: session.user.image ?? null,
  };
});

/** Throws if unauthenticated. Use in route handlers and server actions. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw errors.unauthorized();
  return user;
}

export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

const ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

export interface WorkspaceAccess {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
}

/**
 * Verifies the current user belongs to the workspace, at or above `minRole`.
 *
 * Returns NOT_FOUND rather than FORBIDDEN for a workspace the user is not a
 * member of: telling them it exists would leak the existence of other users'
 * workspaces.
 */
export async function requireWorkspaceAccess(
  workspaceId: string,
  minRole: WorkspaceRole = "VIEWER",
): Promise<WorkspaceAccess> {
  const user = await requireUser();

  const membership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: user.id } },
    select: { role: true },
  });

  if (!membership) throw errors.notFound("Workspace");

  if (ROLE_RANK[membership.role] < ROLE_RANK[minRole]) {
    throw errors.forbidden("this workspace action");
  }

  return { workspaceId, userId: user.id, role: membership.role };
}

/** All workspaces the current user can see, most recently updated first. */
export async function listUserWorkspaces(userId: string) {
  return prisma.workspace.findMany({
    where: { members: { some: { userId } } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      slug: true,
      icon: true,
      description: true,
      members: { where: { userId }, select: { role: true } },
    },
  });
}

/**
 * Resolves the workspace to show. Prefers the requested one, falls back to the
 * user's most recent, and returns null when they have none yet.
 */
export async function resolveWorkspace(userId: string, requestedId?: string) {
  if (requestedId) {
    const membership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: requestedId, userId } },
      select: { workspace: true },
    });
    if (membership) return membership.workspace;
  }

  const fallback = await prisma.workspaceMember.findFirst({
    where: { userId },
    orderBy: { workspace: { updatedAt: "desc" } },
    select: { workspace: true },
  });

  return fallback?.workspace ?? null;
}
