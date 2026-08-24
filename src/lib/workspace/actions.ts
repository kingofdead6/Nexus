"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/session";
import { createWorkspace, renameWorkspace, deleteWorkspace } from "./service";
import { ACTIVE_WORKSPACE_COOKIE, WORKSPACE_COOKIE_OPTIONS } from "./constants";

/**
 * Workspace server actions.
 *
 * The active workspace lives in a cookie so it survives reloads and is
 * readable by server components without a client round trip.
 */

export async function switchWorkspaceAction(workspaceId: string) {
  // Verify membership before honouring the switch — the cookie is client
  // controlled, so an unchecked value would be an access control hole.
  await requireWorkspaceAccess(workspaceId);

  const store = await cookies();
  store.set(ACTIVE_WORKSPACE_COOKIE, workspaceId, {
    ...WORKSPACE_COOKIE_OPTIONS,
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/", "layout");
}

export async function createWorkspaceAction(name: string) {
  const user = await requireUser();
  const workspace = await createWorkspace({ userId: user.id, name });

  const store = await cookies();
  store.set(ACTIVE_WORKSPACE_COOKIE, workspace.id, {
    ...WORKSPACE_COOKIE_OPTIONS,
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/", "layout");
  return { id: workspace.id, name: workspace.name, slug: workspace.slug };
}

export async function renameWorkspaceAction(workspaceId: string, name: string) {
  // Renaming is an admin-level change, not something a viewer can do.
  await requireWorkspaceAccess(workspaceId, "ADMIN");
  const workspace = await renameWorkspace(workspaceId, name);

  revalidatePath("/", "layout");
  return { id: workspace.id, name: workspace.name };
}

export async function deleteWorkspaceAction(workspaceId: string) {
  await requireWorkspaceAccess(workspaceId, "OWNER");
  await deleteWorkspace(workspaceId);

  // Clear the cookie so the next request does not point at a dead workspace.
  const store = await cookies();
  store.delete(ACTIVE_WORKSPACE_COOKIE);

  revalidatePath("/", "layout");
}
