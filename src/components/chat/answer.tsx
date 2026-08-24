"use client";

import { memo, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import type { CitationSource } from "@/lib/rag/citations";
import { cn } from "@/lib/utils/cn";

/**
 * Renders a streamed answer: markdown, fenced code, and inline citation chips
 * that open the source viewer (spec §15, §16).
 */

export const Answer = memo(function Answer({
  content,
  sources,
  onCitationClick,
  streaming = false,
}: {
  content: string;
  sources: CitationSource[];
  onCitationClick?: (source: CitationSource) => void;
  streaming?: boolean;
}) {
  const byIndex = useMemo(
    () => new Map(sources.map((s) => [s.index, s])),
    [sources],
  );

  /**
   * Splits text nodes on [n] markers so citations become interactive without
   * a custom markdown plugin. Done at the text-node level so markers inside
   * code blocks are left alone.
   */
  const renderWithCitations = (children: React.ReactNode): React.ReactNode => {
    return mapText(children, (text, keyPrefix) => {
      const parts: React.ReactNode[] = [];
      const pattern = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
      let last = 0;
      let match: RegExpExecArray | null;

      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) parts.push(text.slice(last, match.index));

        const indices = match[1]
          .split(",")
          .map((n) => Number.parseInt(n.trim(), 10))
          .filter((n) => byIndex.has(n));

        if (indices.length === 0) {
          // Not a real citation — leave the literal text untouched.
          parts.push(match[0]);
        } else {
          for (const index of indices) {
            const source = byIndex.get(index)!;
            parts.push(
              <button
                key={`${keyPrefix}-cite-${index}-${match.index}`}
                type="button"
                onClick={() => onCitationClick?.(source)}
                title={`${source.documentTitle} — ${source.location}`}
                className="mx-0.5 inline-flex h-[16px] min-w-[16px] translate-y-[-1px] items-center justify-center rounded bg-accent-subtle px-1 align-middle text-[10px] font-medium tabular-nums text-accent transition-colors hover:bg-accent hover:text-accent-fg"
              >
                {index}
              </button>,
            );
          }
        }
        last = match.index + match[0].length;
      }

      if (last < text.length) parts.push(text.slice(last));
      return parts.length > 0 ? parts : text;
    });
  };

  return (
    <div
      className={cn(
        "text-[14.5px] leading-[1.72] text-fg",
        streaming && "streaming-caret",
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => (
            <p className="mb-3.5 last:mb-0">{renderWithCitations(children)}</p>
          ),
          li: ({ children }) => (
            <li className="mb-1.5">{renderWithCitations(children)}</li>
          ),
          ul: ({ children }) => (
            <ul className="mb-3.5 ml-5 list-disc space-y-0.5 last:mb-0">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-3.5 ml-5 list-decimal space-y-0.5 last:mb-0">{children}</ol>
          ),
          h1: ({ children }) => (
            <h1 className="mb-2.5 mt-5 text-[17px] font-semibold first:mt-0">
              {renderWithCitations(children)}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-2 mt-5 text-[15.5px] font-semibold first:mt-0">
              {renderWithCitations(children)}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-1.5 mt-4 text-[14.5px] font-semibold first:mt-0">
              {renderWithCitations(children)}
            </h3>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold">{renderWithCitations(children)}</strong>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline underline-offset-2"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="mb-3.5 border-l-2 border-[var(--border-strong)] pl-3.5 text-fg-muted">
              {children}
            </blockquote>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className?.startsWith("language-"));
            if (!isBlock) {
              return (
                <code
                  className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12.5px] text-fg"
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <CodeBlock language={className!.replace("language-", "")}>
                {String(children).replace(/\n$/, "")}
              </CodeBlock>
            );
          },
          pre: ({ children }) => <>{children}</>,
          table: ({ children }) => (
            <div className="mb-3.5 overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
              <table className="w-full text-[13px]">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-[var(--border)] bg-bg-subtle px-3 py-2 text-left font-medium">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-[var(--border)] px-3 py-2 last:border-b-0">
              {renderWithCitations(children)}
            </td>
          ),
          hr: () => <hr className="my-5 border-[var(--border)]" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

/** Recursively maps over text nodes, leaving elements structurally intact. */
function mapText(
  node: React.ReactNode,
  fn: (text: string, keyPrefix: string) => React.ReactNode,
  keyPrefix = "t",
): React.ReactNode {
  if (typeof node === "string") return fn(node, keyPrefix);
  if (Array.isArray(node)) {
    return node.map((child, i) => (
      <span key={`${keyPrefix}-${i}`} className="contents">
        {mapText(child, fn, `${keyPrefix}-${i}`)}
      </span>
    ));
  }
  return node;
}

function CodeBlock({
  language,
  children,
}: {
  language: string;
  children: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard is unavailable over plain HTTP on some browsers; failing
      // silently is better than an error the user cannot act on.
    }
  }

  return (
    <div className="mb-3.5 overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-bg-subtle px-3 py-1.5">
        <span className="font-mono text-[11px] text-fg-subtle">
          {language || "text"}
        </span>
        <button
          type="button"
          onClick={copy}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-fg-muted transition-colors hover:bg-bg-inset hover:text-fg"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" aria-hidden="true" /> Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" /> Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto bg-bg-inset px-3.5 py-3">
        <code className="font-mono text-[12.5px] leading-relaxed text-fg">
          {children}
        </code>
      </pre>
    </div>
  );
}
