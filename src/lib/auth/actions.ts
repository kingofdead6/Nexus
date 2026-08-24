"use server";

import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/observability/logger";
import { createDefaultWorkspace } from "@/lib/workspace/service";
import { hashPassword, signIn, signOut, signUpSchema, credentialsSchema } from "./config";

/**
 * Auth server actions.
 *
 * Return shape is a discriminated result rather than thrown errors, so forms
 * can render field-level messages without a client-side error boundary.
 */

export type AuthResult = { ok: true } | { ok: false; error: string; field?: string };

export async function signUpAction(
  _prev: AuthResult | null,
  formData: FormData,
): Promise<AuthResult> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue.message, field: String(issue.path[0]) };
  }

  const { name, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existing) {
    return {
      ok: false,
      error: "An account with this email already exists.",
      field: "email",
    };
  }

  const user = await prisma.user.create({
    data: {
      name,
      email: normalizedEmail,
      passwordHash: await hashPassword(password),
    },
  });

  // A user with no workspace has nowhere to put knowledge, so the first one
  // is created up front rather than prompting on first load.
  await createDefaultWorkspace(user.id);

  logger.info("auth.signup", { userId: user.id });

  await signIn("credentials", {
    email: normalizedEmail,
    password,
    redirectTo: "/dashboard",
  });

  return { ok: true };
}

export async function signInAction(
  _prev: AuthResult | null,
  formData: FormData,
): Promise<AuthResult> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue.message, field: String(issue.path[0]) };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
      redirectTo: "/dashboard",
    });
    return { ok: true };
  } catch (error) {
    // NextAuth signals a successful redirect by throwing; rethrow so Next
    // can perform the navigation.
    if (isRedirectError(error)) throw error;

    if (error instanceof AuthError) {
      // Deliberately vague: distinguishing "no such user" from "wrong
      // password" would let an attacker enumerate registered emails.
      return { ok: false, error: "Incorrect email or password." };
    }

    logger.error("auth.signin_error", { error });
    return { ok: false, error: "Could not sign in. Please try again." };
  }
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

function isRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

/** Sends signed-in visitors away from the auth pages. */
export async function redirectIfAuthenticated(userId: string | undefined) {
  if (userId) redirect("/dashboard");
}
