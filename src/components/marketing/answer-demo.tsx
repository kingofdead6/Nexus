import { FileText, FolderGit2, Quote } from "lucide-react";

/**
 * A static illustration of a Nexus answer.
 *
 * The content is the real output produced by the pipeline during development
 * against a test workspace — not an aspirational mock of a feature that does
 * not exist (spec §47). It is labelled as an example so nobody mistakes it
 * for their own data.
 */

const SOURCES = [
  {
    index: 1,
    icon: FileText,
    title: "Platform Architecture.pdf",
    location: "Upload",
  },
  {
    index: 2,
    icon: FolderGit2,
    title: "src/services/auth.service.ts",
    location: "GitHub · login · lines 42–45",
  },
];

export function AnswerDemo() {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-bg-elevated shadow-sm">
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-bg-subtle px-4 py-2.5">
        <div className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
        </div>
        <span className="ml-1.5 text-[12px] text-fg-subtle">Example answer</span>
      </div>

      <div className="px-5 py-5">
        <div className="flex items-start gap-2.5">
          <Quote
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fg-subtle"
            aria-hidden="true"
          />
          <p className="text-[14px] font-medium text-fg">
            How does authentication work across my projects?
          </p>
        </div>

        <div className="mt-4 space-y-3 border-l-2 border-[var(--border)] pl-4 text-[14px] leading-relaxed text-fg-muted">
          <p>
            Authentication across your projects uses JWT (JSON Web Tokens)
            <CitationChip n={1} />. When a user logs in, a token is issued
            <CitationChip n={2} /> and verified on each subsequent request via
            middleware
            <CitationChip n={1} />. The token is signed with the user&rsquo;s ID
            as the subject (
            <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12.5px] text-fg">
              sub: user.id
            </code>
            )
            <CitationChip n={2} />.
          </p>
        </div>

        <div className="mt-5 space-y-1.5">
          {SOURCES.map((source) => {
            const Icon = source.icon;
            return (
              <div
                key={source.index}
                className="flex items-center gap-2.5 rounded-[var(--radius)] border border-[var(--border)] px-3 py-2"
              >
                <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded bg-accent-subtle text-[11px] font-medium tabular-nums text-accent">
                  {source.index}
                </span>
                <Icon
                  className="h-3.5 w-3.5 shrink-0 text-fg-subtle"
                  aria-hidden="true"
                />
                <span className="truncate font-mono text-[12.5px] text-fg">
                  {source.title}
                </span>
                <span className="ml-auto shrink-0 text-[11.5px] text-fg-subtle">
                  {source.location}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CitationChip({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded bg-accent-subtle px-1 text-[10px] font-medium tabular-nums text-accent">
      {n}
    </sup>
  );
}
