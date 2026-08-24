"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { toAppError } from "@/lib/errors";
import {
  clearUserToken,
  saveUserChatModel,
  saveUserToken,
  verifyToken,
} from "./user-credentials";

/**
 * AI credential actions.
 *
 * The token is accepted, verified against the provider, and stored encrypted.
 * It is never echoed back — the return value carries only a masked hint.
 */

export type AiSettingsResult =
  | { ok: true; hint?: string; accountName?: string }
  | { ok: false; error: string };

export async function saveAiTokenAction(
  _prev: AiSettingsResult | null,
  formData: FormData,
): Promise<AiSettingsResult> {
  try {
    const user = await requireUser();
    const token = String(formData.get("token") ?? "").trim();

    if (token.length === 0) {
      return { ok: false, error: "Enter a token." };
    }

    // Verified before saving: an invalid token stored now would fail later,
    // mid-question, with an error the user cannot trace back to here.
    const check = await verifyToken(token);
    if (!check.ok) {
      return { ok: false, error: check.error ?? "That token was rejected." };
    }

    const { hint } = await saveUserToken(user.id, token);

    revalidatePath("/settings");
    return { ok: true, hint, accountName: check.name };
  } catch (error) {
    return { ok: false, error: toAppError(error).message };
  }
}

export async function clearAiTokenAction(): Promise<AiSettingsResult> {
  try {
    const user = await requireUser();
    await clearUserToken(user.id);
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toAppError(error).message };
  }
}

export async function saveChatModelAction(
  model: string | null,
): Promise<AiSettingsResult> {
  try {
    const user = await requireUser();
    await saveUserChatModel(user.id, model);
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toAppError(error).message };
  }
}
