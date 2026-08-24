"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUp } from "lucide-react";

/**
 * Dashboard question box (spec §20).
 *
 * Hands the question to /ask rather than answering inline — a real answer
 * needs the conversation view for streaming, citations, and follow-ups.
 */
export function AskLauncher() {
  const [value, setValue] = useState("");
  const router = useRouter();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const question = value.trim();
    if (question.length === 0) return;
    router.push(`/ask?q=${encodeURIComponent(question)}`);
  }

  return (
    <form onSubmit={submit}>
      <label
        htmlFor="dashboard-ask"
        className="mb-2 block text-[13px] font-medium uppercase tracking-wider text-fg-subtle"
      >
        Ask Nexus
      </label>
      <div className="relative">
        <input
          id="dashboard-ask"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="What would you like to know?"
          className="h-11 w-full rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated pl-3.5 pr-11 text-[14px] outline-none transition-colors placeholder:text-fg-subtle focus:border-accent"
        />
        <button
          type="submit"
          disabled={value.trim().length === 0}
          aria-label="Ask"
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[var(--radius)] bg-accent text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-30"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
