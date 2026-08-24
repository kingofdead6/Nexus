import { cookies } from "next/headers";
import { prisma } from "@/lib/db/client";
import { requireUser, listUserWorkspaces } from "@/lib/auth/session";
import { createDefaultWorkspace } from "./service";
import { ACTIVE_WORKSPACE_COOKIE } from "./constants";

/**
 * Resolves the workspace context for the signed-in user.
 *
 * The cookie is a preference, never an authorization: membership is verified
 * against the database before it is honoured, so a tampered cookie selects
 * nothing.
 */
export async function getWorkspaceContext() {
  const user = await requireUser();

  const store = await cookies();
  const requestedId = store.get(ACTIVE_WORKSPACE_COOKIE)?.value;

  let workspaces = await listUserWorkspaces(user.id);

  // A signed-in user with no workspace has nowhere to put anything. This can
  // happen if their only workspace was deleted, so recreate one rather than
  // leaving them stranded on an unusable app.
  if (workspaces.length === 0) {
    await createDefaultWorkspace(user.id);
    workspaces = await listUserWorkspaces(user.id);
  }

  const active =
    (requestedId && workspaces.find((w) => w.id === requestedId)) ||
    workspaces[0];

  return {
    user,
    workspaces: workspaces.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
    })),
    workspace: active,
    role: active.members[0]?.role ?? "VIEWER",
  };
}

/** Whether this workspace has any indexed content yet. */
export async function hasAnyContent(workspaceId: string): Promise<boolean> {
  const count = await prisma.document.count({
    where: { workspaceId },
    take: 1,
  });
  return count > 0;
}
