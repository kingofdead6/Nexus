import { getConfig } from "@/lib/config";
import { errors } from "@/lib/errors";
import type { AIProvider } from "./provider";
import { HuggingFaceProvider } from "./huggingface";
import { resolveUserCredentials } from "./user-credentials";

/**
 * Provider selection (spec §48).
 *
 * Adding a provider means adding a case here and a class implementing
 * AIProvider — nothing else in the codebase changes.
 */

let cached: AIProvider | null = null;
let override: AIProvider | null = null;

/**
 * The server-wide provider, using HF_TOKEN.
 *
 * Used where no user context exists (background jobs started by a sync, for
 * example). Prefer getProviderForUser where a user is known, so inference is
 * billed to whoever asked.
 */
export function getAIProvider(): AIProvider {
  if (override) return override;
  if (cached) return cached;

  const { AI_PROVIDER } = getConfig();

  switch (AI_PROVIDER) {
    case "huggingface":
      cached = new HuggingFaceProvider();
      break;
    default: {
      // Exhaustiveness guard: a new enum member without a case fails to compile.
      const never: never = AI_PROVIDER;
      throw new Error(`Unsupported AI provider: ${String(never)}`);
    }
  }

  return cached;
}

/**
 * A provider using this user's own token when they have supplied one,
 * falling back to the server token.
 *
 * Not cached across users: the whole point is that each may hold a different
 * credential.
 */
export async function getProviderForUser(userId: string): Promise<AIProvider> {
  if (override) return override;

  const credentials = await resolveUserCredentials(userId);

  if (!credentials) {
    throw errors.integrationNotConfigured("An AI provider", [
      "a Hugging Face token in Settings, or HF_TOKEN on the server",
    ]);
  }

  const { AI_PROVIDER } = getConfig();

  switch (AI_PROVIDER) {
    case "huggingface":
      return new HuggingFaceProvider({
        token: credentials.token,
        chatModel: credentials.chatModel,
      });
    default: {
      const never: never = AI_PROVIDER;
      throw new Error(`Unsupported AI provider: ${String(never)}`);
    }
  }
}

/** Test seam for injecting a fake provider. */
export function setAIProvider(provider: AIProvider | null): void {
  override = provider;
  cached = null;
}
