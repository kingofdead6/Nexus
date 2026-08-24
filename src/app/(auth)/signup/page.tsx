import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { AuthForm } from "@/components/auth/auth-form";
import { signUpAction } from "@/lib/auth/actions";

export const metadata: Metadata = { title: "Create account" };

/** Kept short and factual — these are things Nexus actually does. */
const POINTS = [
  "Upload documents and code, or connect GitHub and Drive",
  "Answers cite the exact file, page, and line",
  "Self-hosted — your content stays on your infrastructure",
];

export default function SignupPage() {
  return (
    <>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight">
          Create your account
        </h1>
        <p className="mt-1 text-[13px] text-fg-muted">
          Connect your sources and ask questions across everything you know.
        </p>
      </div>

      <AuthForm mode="signup" action={signUpAction} />

      <ul className="mt-6 space-y-2">
        {POINTS.map((point) => (
          <li key={point} className="flex gap-2">
            <Check
              className="mt-[3px] h-3 w-3 shrink-0 text-accent"
              aria-hidden="true"
            />
            <span className="text-[12.5px] leading-relaxed text-fg-muted">
              {point}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-7 border-t border-[var(--border)] pt-5">
        <p className="text-[12.5px] text-fg-muted">Already have an account?</p>
        <Link
          href="/login"
          className="mt-2 flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] text-[13px] font-medium transition-colors hover:bg-bg-subtle"
        >
          Sign in
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <p className="mt-3 text-center text-[11.5px] leading-relaxed text-fg-subtle">
          By creating an account you agree to the{" "}
          <Link href="/terms" className="text-fg-muted hover:underline">
            terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-fg-muted hover:underline">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </>
  );
}
