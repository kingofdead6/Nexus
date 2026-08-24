/**
 * Shared workspace constants.
 *
 * Kept out of actions.ts because a "use server" module may only export async
 * functions — exporting a constant from there is a build error.
 */
export const ACTIVE_WORKSPACE_COOKIE = "nexus-workspace";

/** Cookie options for the active-workspace preference. */
export const WORKSPACE_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
} as const;
