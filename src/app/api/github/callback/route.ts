import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { encryptSecret } from "@/lib/security/crypto";
import { logger } from "@/lib/observability/logger";
import { exchangeCodeForToken, GitHubClient } from "@/lib/connectors/github/client";
import { verifyOAuthState } from "@/lib/connectors/oauth-state";

/**
 * Completes the GitHub connection.
 *
 * The token is encrypted before it touches the database and never leaves the
 * server (spec §24). Errors redirect back to /sources with a readable message
 * rather than rendering raw JSON at a callback URL.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error_description");

  let destination = "/sources";

  try {
    const user = await requireUser();

    if (oauthError) throw new Error(oauthError);
    if (!code || !state) throw new Error("GitHub did not return an authorisation code.");

    const { workspaceId } = await verifyOAuthState(state);

    const token = await exchangeCodeForToken(code);
    const viewer = await new GitHubClient(token.accessToken).getViewer();

    await prisma.connectedAccount.upsert({
      where: {
        userId_provider_providerAccountId: {
          userId: user.id,
          provider: "GITHUB",
          providerAccountId: String(viewer.id),
        },
      },
      create: {
        userId: user.id,
        provider: "GITHUB",
        providerAccountId: String(viewer.id),
        accessTokenEncrypted: encryptSecret(token.accessToken),
        refreshTokenEncrypted: token.refreshToken
          ? encryptSecret(token.refreshToken)
          : null,
        expiresAt: token.expiresAt,
        scope: token.scope,
        metadata: { login: viewer.login, avatarUrl: viewer.avatarUrl },
      },
      update: {
        accessTokenEncrypted: encryptSecret(token.accessToken),
        refreshTokenEncrypted: token.refreshToken
          ? encryptSecret(token.refreshToken)
          : null,
        expiresAt: token.expiresAt,
        scope: token.scope,
        metadata: { login: viewer.login, avatarUrl: viewer.avatarUrl },
      },
    });

    logger.info("github.connected", { userId: user.id, login: viewer.login });
    destination = `/sources/github?workspace=${workspaceId}`;
  } catch (error) {
    logger.error("github.callback_failed", { error });
    const message =
      error instanceof Error ? error.message : "Could not connect GitHub.";
    destination = `/sources?error=${encodeURIComponent(message)}`;
  }

  redirect(destination);
}
