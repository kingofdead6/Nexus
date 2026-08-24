import Link from "next/link";
import { PageHeader, Section } from "@/components/marketing/chrome";

export const metadata = {
  title: "About",
  description: "Why Nexus exists and the principles it is built on.",
};

const PRINCIPLES = [
  {
    title: "An answer you cannot check is worth little",
    body: "A confident summary with no provenance is a liability — you still have to go find the source to trust it. Every claim Nexus makes points at the passage it came from, down to the line range. When a model cites something that was not in its context, that citation is removed rather than displayed.",
  },
  {
    title: "Your knowledge is not one kind of thing",
    body: "Notes, papers, specifications, and source code all answer different halves of the same question. A tool that only reads PDFs cannot tell you whether your implementation matches your design document. Nexus is built around a connector abstraction so a new source type does not mean rewriting retrieval.",
  },
  {
    title: "Boring where it counts",
    body: "Credentials encrypted at rest, workspace isolation enforced in SQL, secrets caught before indexing rather than filtered afterwards. None of this is interesting, which is the point — it should be predictable enough that you stop thinking about it.",
  },
  {
    title: "Efficient by default",
    body: "Embeddings and inference cost real money. Content hashing means unchanged files are never re-embedded, retrieval is bounded by a context budget, and chunk sizes and model choices are configuration rather than code. Re-syncing a repository where nothing changed should cost approximately nothing.",
  },
  {
    title: "Say what is true",
    body: "A feature either works or is marked unavailable. No placeholder buttons, no invented statistics, no progress bars driven by timers instead of real counters. If Nexus cannot answer from your data, it says so instead of filling the gap with something plausible.",
  },
];

export default function AboutPage() {
  return (
    <>
      <Section className="pb-6 pt-16">
        <PageHeader
          eyebrow="About"
          title="Why Nexus"
          description="Most of what you know is scattered across files, repositories, and drives that cannot talk to each other. Search finds documents; it does not answer questions. Nexus is an attempt at the thing in between."
        />
      </Section>

      <Section className="py-8">
        <div className="mx-auto max-w-2xl space-y-5 text-[14.5px] leading-relaxed text-fg-muted">
          <p>
            The problem is not that information is missing. It is that
            answering a question means remembering which of four places holds
            the relevant piece, opening each one, and reassembling the answer
            yourself. The knowledge is there; the connections are not.
          </p>
          <p>
            Nexus indexes what you connect into a single searchable base, then
            answers questions across all of it at once. Asking how
            authentication works can draw on the design document in your drive,
            the implementation in your repository, and the notes you wrote six
            months ago — in one answer, with each part attributed to where it
            came from.
          </p>
          <p>
            It is designed as infrastructure rather than a chat wrapper. The
            retrieval layer is independent of the model, the AI provider sits
            behind an interface so it can be swapped, and connectors are
            pluggable so new sources do not disturb what already works.
          </p>
        </div>
      </Section>

      <Section className="py-10">
        <div className="border-t border-[var(--border)] pt-9">
          <h2 className="text-xl font-semibold tracking-tight">Principles</h2>
          <div className="mt-8 space-y-8">
            {PRINCIPLES.map((principle) => (
              <div key={principle.title} className="max-w-2xl">
                <h3 className="text-[15px] font-medium">{principle.title}</h3>
                <p className="mt-2 text-pretty text-[13.5px] leading-relaxed text-fg-muted">
                  {principle.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section className="pb-24 pt-6">
        <div className="rounded-xl border border-[var(--border)] bg-bg-subtle p-6 sm:p-8">
          <h2 className="text-lg font-semibold tracking-tight">
            Run it yourself
          </h2>
          <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-fg-muted">
            Nexus is self-hosted. You supply a PostgreSQL database with
            pgvector and an AI provider token, and your content stays on
            infrastructure you control.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/docs"
              className="inline-flex h-9 items-center rounded-[var(--radius)] bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
            >
              Read the docs
            </Link>
            <Link
              href="/security"
              className="inline-flex h-9 items-center rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-3.5 text-[13px] font-medium transition-colors hover:bg-bg-subtle"
            >
              Security practices
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
