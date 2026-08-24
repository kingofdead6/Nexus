import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthForm } from "@/components/auth/auth-form";
import { signInAction } from "@/lib/auth/actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage(props: {
  searchParams: Promise<{ from?: string }>;
}) {
  // The proxy sets ?from= when it redirects an unauthenticated visitor, so we
  // can tell them why they landed here rather than leaving it unexplained.
  const { from } = await props.searchParams;

  return (
    <>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-1 text-[13px] text-fg-muted">
          {from
            ? "Sign in to continue where you left off."
            : "Sign in to reach your knowledge base."}
        </p>
      </div>

      <AuthForm mode="login" action={signInAction} />

      <div className="mt-8 border-t border-[var(--border)] pt-5">
        <p className="text-[12.5px] text-fg-muted">New to Nexus?</p>
        <Link
          href="/signup"
          className="mt-2 flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] text-[13px] font-medium transition-colors hover:bg-bg-subtle"
        >
          Create an account
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <Link
          href="/features"
          className="mt-2 flex h-9 items-center justify-center rounded-[var(--radius)] text-[13px] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
        >
          See what Nexus does
        </Link>
      </div>
    </>
  );
}
