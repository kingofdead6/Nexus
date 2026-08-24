import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/client";
import { encryptSecret } from "@/lib/security/crypto";
import { logger } from "@/lib/observability/logger";
import {
  exchangeCodeForToken,
  GoogleDriveClient,
} from "@/lib/connectors/google-drive/client";
import { verifyOAuthState } from "@/lib/connectors/oauth-state";

/** Completes the Drive connection, storing tokens encrypted (spec §24). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  let destination = "/sources";

  try {
    const user = await requireUser();

    if (oauthError) throw new Error(`Google returned: ${oauthError}`);
    if (!code || !state) {
      throw new Error("Google did not return an authorisation code.");
    }

    await verifyOAuthState(state);

    const token = await exchangeCodeForToken(code);
    const profile = await new GoogleDriveClient(token.accessToken).getUser();

    await prisma.connectedAccount.upsert({
      where: {
        userId_provider_providerAccountId: {
          userId: user.id,
          provider: "GOOGLE_DRIVE",
          providerAccountId: profile.email,
        },
      },
      create: {
        userId: user.id,
        provider: "GOOGLE_DRIVE",
        providerAccountId: profile.email,
        accessTokenEncrypted: encryptSecret(token.accessToken),
        refreshTokenEncrypted: token.refreshToken
          ? encryptSecret(token.refreshToken)
          : null,
        expiresAt: token.expiresAt,
        scope: token.scope,
        metadata: { email: profile.email, name: profile.name },
      },
      update: {
        accessTokenEncrypted: encryptSecret(token.accessToken),
        // Google omits the refresh token on re-grant; keep the stored one
        // rather than nulling a still-valid credential.
        ...(token.refreshToken
          ? { refreshTokenEncrypted: encryptSecret(token.refreshToken) }
          : {}),
        expiresAt: token.expiresAt,
        scope: token.scope,
        metadata: { email: profile.email, name: profile.name },
      },
    });

    logger.info("drive.connected", { userId: user.id });
    destination = "/sources/google-drive";
  } catch (error) {
    logger.error("drive.callback_failed", { error });
    const message =
      error instanceof Error ? error.message : "Could not connect Google Drive.";
    destination = `/sources?error=${encodeURIComponent(message)}`;
  }

  redirect(destination);
}
