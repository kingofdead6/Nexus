import Link from "next/link";
import { ArrowRight, Minus } from "lucide-react";
import { PageHeader, Section } from "@/components/marketing/chrome";

export const metadata = {
  title: "Features",
  description:
    "How Nexus ingests, indexes, and retrieves your knowledge — and what it deliberately will not do.",
};

/**
 * Feature status is stated honestly (spec §47). "Available" means implemented
 * and tested; "Needs setup" means the code is complete but requires
 * credentials the operator must supply. Nothing is listed as working that is
 * not, and nothing is quietly omitted.
 */
type Status = "available" | "needs-setup";

interface Feature {
  title: string;
  body: string;
  status: Status;
  note?: string;
}

const GROUPS: Array<{ heading: string; blurb: string; features: Feature[] }> = [
  {
    heading: "Ingestion",
    blurb: "Getting content in, without wasting API calls or indexing secrets.",
    features: [
      {
        title: "File uploads",
        body: "PDF, DOCX, TXT, Markdown, JSON, CSV, and common source files. Drag and drop, with each stage of ingestion visible as it runs.",
        status: "available",
      },
      {
        title: "Code-aware chunking",
        body: "Source files split on function and class boundaries rather than arbitrary character counts, preserving the symbol name and line range so answers can cite them precisely.",
        status: "available",
      },
      {
        title: "Secret detection",
        body: "Content is scanned before it is stored, embedded, or sent to a model. Files containing credentials are skipped and reported rather than indexed.",
        status: "available",
      },
      {
        title: "Incremental sync",
        body: "Content hashes decide what changed. Unchanged documents are never re-embedded, which keeps repeated syncs close to free.",
        status: "available",
      },
      {
        title: "GitHub repositories",
        body: "Connect a GitHub App, pick specific repositories, and index them read-only. Nexus never writes to your repositories.",
        status: "needs-setup",
        note: "Requires a GitHub App registered by the operator.",
      },
      {
        title: "Google Drive",
        body: "Browse your folder hierarchy and select what to index. Google-native documents are exported to text before chunking.",
        status: "needs-setup",
        note: "Requires Google OAuth credentials from a Cloud Console project.",
      },
    ],
  },
  {
    heading: "Retrieval and answers",
    blurb: "Finding the right passages, then answering from them and nothing else.",
    features: [
      {
        title: "Hybrid search",
        body: "Semantic search over pgvector combined with PostgreSQL full-text search, fused by rank so both a vague description and an exact identifier find their target.",
        status: "available",
      },
      {
        title: "Precise citations",
        body: "Answers cite file paths with line ranges, PDF page numbers, and document sections. Citations the model invents are removed rather than rendered.",
        status: "available",
      },
      {
        title: "Cross-source reasoning",
        body: "A single question can pull from an uploaded PDF, a Drive document, and a repository at once — the basis for asking whether an implementation matches its specification.",
        status: "available",
      },
      {
        title: "Scoped questions",
        body: "Restrict a conversation to one repository, one folder, one source type, or the whole workspace.",
        status: "available",
      },
      {
        title: "Context budget",
        body: "Only the passages relevant to the current question are sent to the model — never your whole knowledge base.",
        status: "available",
      },
      {
        title: "Streaming responses",
        body: "Answers stream as they are generated, with sources shown before the first word arrives.",
        status: "available",
      },
    ],
  },
  {
    heading: "Working with your knowledge",
    blurb: "Seeing what is indexed, and where each answer came from.",
    features: [
      {
        title: "Knowledge explorer",
        body: "Filter, sort, search, tag, re-index, and delete indexed documents, with metadata for each.",
        status: "available",
      },
      {
        title: "Source viewer",
        body: "Open the original behind any citation — syntax-highlighted code with the cited lines marked, or a PDF at the cited page.",
        status: "available",
      },
      {
        title: "Workspaces",
        body: "Separate contexts for separate concerns, each with its own sources, documents, conversations, and settings. Workspaces cannot read each other's data.",
        status: "available",
      },
      {
        title: "Knowledge graph",
        body: "Concepts extracted from indexed content, with the documents that mention them and the relationships between them.",
        status: "available",
      },
      {
        title: "Answer modes",
        body: "Ask for direct answers, Research to synthesise across sources, Code to prioritise repositories, and Study for explanations and quizzes.",
        status: "available",
      },
      {
        title: "Command palette",
        body: "Ctrl/Cmd + K for search, navigation, connecting sources, and starting a conversation.",
        status: "available",
      },
    ],
  },
];

const NON_GOALS = [
  "Nexus never writes to your repositories — no commits, branches, issues, or pull requests.",
  "Your entire knowledge base is never sent to a model; only passages retrieved for the current question.",
  "Files that look like they contain credentials are skipped, not indexed and filtered later.",
  "Sources are never indexed automatically. You choose each repository and folder.",
];

export default function FeaturesPage() {
  return (
    <>
      <Section className="pb-4 pt-16">
        <PageHeader
          eyebrow="Features"
          title="What Nexus does"
          description="A knowledge base is only useful if you can trust what it tells you. These are the pieces that make an answer checkable — and the things Nexus deliberately refuses to do."
        />
      </Section>

      {GROUPS.map((group) => (
        <Section key={group.heading} className="py-10">
          <div className="border-t border-[var(--border)] pt-9">
            <h2 className="text-xl font-semibold tracking-tight">
              {group.heading}
            </h2>
            <p className="mt-1.5 max-w-xl text-[14px] leading-relaxed text-fg-muted">
              {group.blurb}
            </p>

            <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {group.features.map((feature) => (
                <div key={feature.title}>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[14.5px] font-medium">{feature.title}</h3>
                    {feature.status === "needs-setup" ? (
                      <span className="rounded-full bg-bg-inset px-2 py-0.5 text-[10.5px] font-medium text-fg-muted">
                        Needs setup
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-pretty text-[13.5px] leading-relaxed text-fg-muted">
                    {feature.body}
                  </p>
                  {feature.note ? (
                    <p className="mt-1.5 text-[12.5px] text-fg-subtle">
                      {feature.note}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </Section>
      ))}

      <Section className="py-10">
        <div className="rounded-xl border border-[var(--border)] bg-bg-subtle p-6 sm:p-8">
          <h2 className="text-lg font-semibold tracking-tight">
            What Nexus will not do
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-muted">
            Constraints are as much a feature as capabilities.
          </p>
          <ul className="mt-5 space-y-2.5">
            {NON_GOALS.map((item) => (
              <li key={item} className="flex gap-2.5">
                <Minus
                  className="mt-[3px] h-3.5 w-3.5 shrink-0 text-fg-subtle"
                  aria-hidden="true"
                />
                <span className="text-[13.5px] leading-relaxed text-fg-muted">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section className="pb-24 pt-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/signup"
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius)] bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Get started
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href="/security"
            className="inline-flex h-10 items-center rounded-[var(--radius)] border border-[var(--border)] px-4 text-sm font-medium transition-colors hover:bg-bg-subtle"
          >
            How your data is handled
          </Link>
        </div>
      </Section>
    </>
  );
}
