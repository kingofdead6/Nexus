import Link from "next/link";
import {
  ArrowRight,
  FileStack,
  FolderGit2,
  HardDriveDownload,
  Link2,
  Lock,
  Quote,
  Search,
  Share2,
} from "lucide-react";
import { Section } from "@/components/marketing/chrome";
import { AnswerDemo } from "@/components/marketing/answer-demo";

export const metadata = {
  title: { absolute: "Nexus — An AI knowledge OS" },
  description:
    "Connect your documents, code, and drive. Ask questions across everything you know, and get answers that cite exactly where they came from.",
};

const SOURCES = [
  { icon: FileStack, label: "Uploads", detail: "PDF, DOCX, Markdown, CSV, code" },
  { icon: FolderGit2, label: "GitHub", detail: "Repositories you choose" },
  { icon: HardDriveDownload, label: "Google Drive", detail: "Folders you select" },
  { icon: Link2, label: "URLs", detail: "Pages worth keeping" },
];

const CAPABILITIES = [
  {
    icon: Quote,
    title: "Answers you can check",
    body: "Every claim carries a citation to the chunk it came from — a file path and line range for code, a page for a PDF. Click it and read the original. A reference the model invents is dropped rather than shown.",
  },
  {
    icon: Share2,
    title: "Reasoning across sources",
    body: "One question can draw on a design document in Drive, the implementation on GitHub, and a PDF you uploaded. Asking whether the code matches the spec is a question Nexus can actually answer.",
  },
  {
    icon: Search,
    title: "Hybrid retrieval",
    body: "Vector search finds what you meant; full-text search finds the exact identifier you typed. Results are fused by rank, so a precise symbol name and a fuzzy description both land.",
  },
  {
    icon: Lock,
    title: "Careful with credentials",
    body: "Files are scanned for secrets before anything is stored, embedded, or sent to a model. A file that trips detection is skipped and reported, never indexed.",
  },
];

const PIPELINE = [
  { step: "Connect", detail: "Pick the repositories and folders to index — never everything by default." },
  { step: "Extract", detail: "Text is pulled from each file and normalised into a common form." },
  { step: "Chunk", detail: "Prose splits on meaning; code splits on functions and classes, keeping line numbers." },
  { step: "Embed", detail: "Unchanged content is never re-embedded, so syncing stays cheap." },
  { step: "Ask", detail: "Retrieval selects only what your question needs, then the model answers with citations." },
];

export default function LandingPage() {
  return (
    <>
      {/* Hero — restrained, per spec §27 */}
      <Section className="pb-10 pt-16 sm:pb-14 sm:pt-24">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
              Everything you know,
              <br />
              <span className="text-accent">actually searchable.</span>
            </h1>

            <p className="mt-5 max-w-lg text-pretty text-[15.5px] leading-relaxed text-fg-muted">
              Nexus indexes your documents, repositories, and drive into one
              knowledge base, then answers questions across all of it — citing
              the exact file, page, and line each answer came from.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="inline-flex h-10 items-center gap-2 rounded-[var(--radius)] bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-90"
              >
                Get started
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/features"
                className="inline-flex h-10 items-center rounded-[var(--radius)] border border-[var(--border)] px-4 text-sm font-medium transition-colors hover:bg-bg-subtle"
              >
                See how it works
              </Link>
            </div>

            <p className="mt-5 text-[13px] text-fg-subtle">
              Self-hosted. Your data stays on infrastructure you control.
            </p>
          </div>

          <AnswerDemo />
        </div>
      </Section>

      {/* Sources */}
      <Section className="py-12">
        <div className="rounded-xl border border-[var(--border)] bg-bg-subtle p-6 sm:p-8">
          <h2 className="text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
            Connect what you already use
          </h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SOURCES.map((source) => {
              const Icon = source.icon;
              return (
                <div key={source.label} className="flex items-start gap-3">
                  <Icon
                    className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-medium">{source.label}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-muted">
                      {source.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Section>

      {/* Capabilities */}
      <Section className="py-14">
        <h2 className="max-w-xl text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
          Built to be trusted, not just impressive
        </h2>

        <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2">
          {CAPABILITIES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title}>
                <div className="flex h-8 w-8 items-center justify-center rounded-[var(--radius)] bg-accent-subtle">
                  <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
                </div>
                <h3 className="mt-3.5 text-[15px] font-medium">{item.title}</h3>
                <p className="mt-1.5 text-pretty text-[13.5px] leading-relaxed text-fg-muted">
                  {item.body}
                </p>
              </div>
            );
          })}
        </div>
      </Section>

      {/* Pipeline */}
      <Section className="py-14">
        <div className="rounded-xl border border-[var(--border)] p-6 sm:p-9">
          <h2 className="text-balance text-2xl font-semibold tracking-tight">
            What happens to a file
          </h2>
          <p className="mt-2.5 max-w-xl text-[14px] leading-relaxed text-fg-muted">
            Nothing is a black box. Each stage is visible while it runs, and
            failures say what went wrong.
          </p>

          <ol className="mt-8 space-y-0">
            {PIPELINE.map((stage, i) => (
              <li key={stage.step} className="relative flex gap-4 pb-7 last:pb-0">
                {i < PIPELINE.length - 1 ? (
                  <span
                    className="absolute left-[13px] top-7 h-full w-px bg-[var(--border)]"
                    aria-hidden="true"
                  />
                ) : null}
                <span className="relative z-10 flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-bg-elevated text-[12px] font-medium tabular-nums text-fg-muted">
                  {i + 1}
                </span>
                <div className="pt-0.5">
                  <p className="text-[14px] font-medium">{stage.step}</p>
                  <p className="mt-1 max-w-lg text-[13.5px] leading-relaxed text-fg-muted">
                    {stage.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      {/* Close */}
      <Section className="pb-24 pt-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-xl border border-[var(--border)] bg-bg-subtle p-8 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">
              Start with one document.
            </h2>
            <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-fg-muted">
              Upload a PDF, ask it a question, and click the citation to see
              exactly where the answer came from.
            </p>
          </div>
          <Link
            href="/signup"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[var(--radius)] bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Create an account
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Section>
    </>
  );
}
