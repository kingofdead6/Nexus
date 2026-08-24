"use client";

import { useActionState } from "react";
import { Button, Field, Input, Spinner } from "@/components/ui";
import type { AuthResult } from "@/lib/auth/actions";

/**
 * Shared sign-in / sign-up form.
 *
 * useActionState keeps pending state and server-returned errors in sync
 * without client-side fetch plumbing.
 */
export function AuthForm({
  mode,
  action,
}: {
  mode: "login" | "signup";
  action: (prev: AuthResult | null, formData: FormData) => Promise<AuthResult>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const isSignup = mode === "signup";
  const error = state && !state.ok ? state : null;

  return (
    <form action={formAction} className="space-y-4">
      {isSignup ? (
        <Field
          label="Name"
          htmlFor="name"
          error={error?.field === "name" ? error.error : undefined}
        >
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Ada Lovelace"
            required
            autoFocus
          />
        </Field>
      ) : null}

      <Field
        label="Email"
        htmlFor="email"
        error={error?.field === "email" ? error.error : undefined}
      >
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          autoFocus={!isSignup}
        />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        error={error?.field === "password" ? error.error : undefined}
        hint={isSignup ? "At least 8 characters." : undefined}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          required
          minLength={8}
        />
      </Field>

      {error && !error.field ? (
        <p className="rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
          {error.error}
        </p>
      ) : null}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="w-full justify-center"
        disabled={pending}
      >
        {pending ? <Spinner /> : null}
        {isSignup ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}
