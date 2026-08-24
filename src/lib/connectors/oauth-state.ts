import { randomBytes, createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { safeEqual } from "@/lib/security/crypto";
import { errors } from "@/lib/errors";

/**
 * OAuth state (spec §23 CSRF protection).
 *
 * The state parameter is bound to a nonce stored in an HTTP-only cookie and
 * signed with AUTH_SECRET. An attacker cannot forge a callback that completes
 * a connection into someone else's account.
 */

const COOKIE = "nexus-oauth-state";

function sign(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for OAuth state");
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export async function createOAuthState(payload: {
  provider: string;
  workspaceId: string;
}): Promise<string> {
  const nonce = randomBytes(16).toString("base64url");
  const raw = JSON.stringify({ ...payload, nonce });
  const encoded = Buffer.from(raw).toString("base64url");
  const state = `${encoded}.${sign(encoded)}`;

  const store = await cookies();
  store.set(COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600, // Ten minutes is ample for an authorisation round trip.
  });

  return state;
}

export async function verifyOAuthState(state: string): Promise<{
  provider: string;
  workspaceId: string;
}> {
  const [encoded, signature] = state.split(".");
  if (!encoded || !signature || !safeEqual(signature, sign(encoded))) {
    throw errors.validation("This authorisation link is invalid or expired.");
  }

  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString()) as {
    provider: string;
    workspaceId: string;
    nonce: string;
  };

  const store = await cookies();
  const nonce = store.get(COOKIE)?.value;

  if (!nonce || !safeEqual(nonce, payload.nonce)) {
    throw errors.validation(
      "This authorisation could not be verified. Start the connection again.",
    );
  }

  // Single use: consuming the nonce prevents replay.
  store.delete(COOKIE);

  return { provider: payload.provider, workspaceId: payload.workspaceId };
}
