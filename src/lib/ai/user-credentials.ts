import { cache } from "react";
import { prisma } from "@/lib/db/client";
import { getConfig } from "@/lib/config";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { logger } from "@/lib/observability/logger";
import { errors } from "@/lib/errors";

/**
 * Per-user AI provider credentials (spec §2).
 *
 * A user can supply their own Hugging Face token so inference is billed to
 * their account rather than the operator's. When they have not, the
 * server-wide HF_TOKEN is used, so an existing deployment keeps working and
 * nobody is forced to provide one.
 *
 * The token is encrypted at rest and never returned to the client — settings
 * shows only a masked hint derived at save time.
 */

export interface ResolvedCredentials {
  token: string;
  chatModel: string;
  /** Where the token came from, so the UI can say which is in use. */
  origin: "user" | "server";
}

/** Last four characters, enough to recognise a token without exposing it. */
export function buildTokenHint(token: string): string {
  const tail = token.slice(-4);
  return `hf_…${tail}`;
}

/**
 * Rejects tokens that are obviously not Hugging Face tokens, so a user gets a
 * clear message now rather than a confusing provider error later.
 */
export function validateTokenShape(token: string): void {
  const trimmed = token.trim();

  if (!trimmed.startsWith("hf_")) {
    throw errors.validation(
      "A Hugging Face token starts with 'hf_'. Copy it from huggingface.co/settings/tokens.",
    );
  }
  if (trimmed.length < 20) {
    throw errors.validation("That token looks too short to be valid.");
  }
}

/**
 * Resolves which credentials to use for a user.
 *
 * Deduplicated per request, since a single chat turn asks for this more than
 * once (embedding the query, then generating).
 */
export const resolveUserCredentials = cache(
  async (userId: string): Promise<ResolvedCredentials | null> => {
    const config = getConfig();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { aiTokenEncrypted: true, aiChatModel: true },
    });

    if (user?.aiTokenEncrypted) {
      try {
        return {
          token: decryptSecret(user.aiTokenEncrypted),
          chatModel: user.aiChatModel || config.HF_CHAT_MODEL,
          origin: "user",
        };
      } catch (error) {
        // A stored token that will not decrypt means ENCRYPTION_KEY changed.
        // Fall through to the server token rather than failing outright.
        logger.warn("ai.user_token_undecryptable", { userId, error });
      }
    }

    if (config.HF_TOKEN) {
      return {
        token: config.HF_TOKEN,
        chatModel: user?.aiChatModel || config.HF_CHAT_MODEL,
        origin: "server",
      };
    }

    return null;
  },
);

export async function saveUserToken(
  userId: string,
  token: string,
): Promise<{ hint: string }> {
  validateTokenShape(token);
  const trimmed = token.trim();

  const hint = buildTokenHint(trimmed);

  await prisma.user.update({
    where: { id: userId },
    data: {
      aiTokenEncrypted: encryptSecret(trimmed),
      aiTokenHint: hint,
    },
  });

  logger.info("ai.user_token_saved", { userId });
  return { hint };
}

export async function clearUserToken(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { aiTokenEncrypted: null, aiTokenHint: null },
  });
  logger.info("ai.user_token_cleared", { userId });
}

export async function saveUserChatModel(
  userId: string,
  model: string | null,
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { aiChatModel: model?.trim() || null },
  });
}

/** Safe view for settings: never includes the token itself. */
export async function getUserAiSettings(userId: string) {
  const config = getConfig();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { aiTokenHint: true, aiChatModel: true, aiTokenEncrypted: true },
  });

  return {
    hasOwnToken: Boolean(user?.aiTokenEncrypted),
    tokenHint: user?.aiTokenHint ?? null,
    chatModel: user?.aiChatModel ?? null,
    defaultChatModel: config.HF_CHAT_MODEL,
    serverTokenAvailable: Boolean(config.HF_TOKEN),
  };
}

/**
 * Verifies a token against the provider before saving it.
 *
 * Storing an invalid token would fail later, in the middle of a question,
 * with an error the user cannot connect back to this settings page.
 */
export async function verifyToken(token: string): Promise<{
  ok: boolean;
  name?: string;
  error?: string;
}> {
  try {
    const response = await fetch("https://huggingface.co/api/whoami-v2", {
      headers: { Authorization: `Bearer ${token.trim()}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return {
        ok: false,
        error:
          response.status === 401
            ? "Hugging Face rejected this token."
            : `Hugging Face returned ${response.status}.`,
      };
    }

    const data = (await response.json()) as { name?: string };
    return { ok: true, name: data.name };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { ok: false, error: "Hugging Face did not respond in time." };
    }
    return { ok: false, error: "Could not reach Hugging Face to verify." };
  }
}
