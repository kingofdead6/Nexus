import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/config";

/**
 * Route protection.
 *
 * Next 16 renamed `middleware` to `proxy`; the runtime is Node and cannot be
 * set to edge. Unauthenticated visitors to an app route are redirected to
 * login rather than reaching a page that throws — a 500 is the wrong answer
 * to "you are not signed in" (spec §37).
 */

/**
 * Routes reachable without a session. The marketing pages explain the product
 * to someone who has not signed up yet; bouncing them to /login would leave
 * them with no idea what Nexus is.
 */
const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/about",
  "/features",
  "/security",
  "/docs",
  "/privacy",
  "/terms",
];

/**
 * Routes holding private data. An allow-list of what to guard, rather than
 * guarding everything and exempting the rest: adding a new public page then
 * cannot accidentally sit behind auth, and a new private route is a
 * deliberate one-line addition here.
 */
const PROTECTED_PREFIXES = [
  "/dashboard",
  "/ask",
  "/knowledge",
  "/sources",
  "/graph",
  "/activity",
  "/settings",
  "/workspace",
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Auth endpoints must stay reachable to perform sign-in itself.
  if (pathname.startsWith("/api/auth")) return NextResponse.next();

  // The landing page itself is public; it decides what to show per session.
  if (pathname === "/") return NextResponse.next();

  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  if (isPublic) return NextResponse.next();

  /*
   * Every API route stays guarded by default — an endpoint added later must
   * not become public because someone forgot to list it. (/api/auth is
   * already exempt above, since sign-in itself needs it.)
   */
  const isApi = pathname.startsWith("/api/");

  /*
   * Page routes are guarded by an allow-list. Anything not on it is either a
   * public page or does not exist, and both should reach Next rather than be
   * redirected — sending a mistyped URL to a login screen tells the visitor
   * they need an account for a page that was never there.
   *
   * This list is defence in depth, not the only check: every protected page
   * also calls requireUser() or requireWorkspaceAccess() server-side, so a
   * route missing from here still cannot leak data.
   */
  const isProtectedPage = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!isApi && !isProtectedPage) return NextResponse.next();

  const session = await auth();
  if (session?.user?.id) return NextResponse.next();

  // API routes get a JSON 401; a redirect would be meaningless to a fetch.
  if (isApi) {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "You need to sign in to continue.",
        },
      },
      { status: 401 },
    );
  }

  // Preserve the destination so login can return the user where they meant to go.
  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/") loginUrl.searchParams.set("from", pathname);

  return NextResponse.redirect(loginUrl);
}

export const config = {
  /*
   * Skip Next internals and static assets. Matching those would add an auth
   * lookup to every image and script request.
   */
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
