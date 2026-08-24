import Link from "next/link";
import { NexusMark } from "@/components/layout/nexus-mark";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 text-center">
      <NexusMark className="h-7 w-7" />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">
        This page does not exist
      </h1>
      <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-fg-muted">
        The link may be out of date, or the page may have moved.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-[var(--radius)] bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
        >
          Go home
        </Link>
        <Link
          href="/docs"
          className="inline-flex h-9 items-center rounded-[var(--radius)] border border-[var(--border)] px-3.5 text-[13px] font-medium transition-colors hover:bg-bg-subtle"
        >
          Documentation
        </Link>
      </div>
    </div>
  );
}
