import { getConfig } from "@/lib/config";
import { estimateTokens } from "@/lib/ingestion/chunking/types";
import { redactSecrets } from "@/lib/security/secret-detection";
import type { RetrievedChunk } from "./retrieval";
import { formatLocation } from "./citations";

/**
 * Context selection (spec §13, §23).
 *
 * Never dumps the knowledge base into the prompt. Chunks are admitted in rank
 * order until the token budget is exhausted, so the provider only ever sees
 * what the current question needs.
 */

export interface SelectedContext {
  chunks: RetrievedChunk[];
  /** Rendered context block, ready to embed in the prompt. */
  text: string;
  estimatedTokens: number;
  /** Chunks dropped because the budget ran out. */
  droppedCount: number;
}

export function selectContext(
  chunks: RetrievedChunk[],
  options: { tokenBudget?: number; maxPerDocument?: number } = {},
): SelectedContext {
  const budget = options.tokenBudget ?? getConfig().CONTEXT_TOKEN_BUDGET;
  const maxPerDocument = options.maxPerDocument ?? 4;

  const selected: RetrievedChunk[] = [];
  const perDocument = new Map<string, number>();
  let used = 0;

  for (const chunk of chunks) {
    // Cap any single document's share so one large file cannot crowd out
    // every other source — cross-source answers depend on breadth (spec §33).
    const count = perDocument.get(chunk.documentId) ?? 0;
    if (count >= maxPerDocument) continue;

    const rendered = renderChunk(chunk, selected.length + 1);
    const cost = estimateTokens(rendered);

    if (used + cost > budget) {
      // Keep scanning: a later, smaller chunk may still fit and add a source.
      continue;
    }

    selected.push(chunk);
    perDocument.set(chunk.documentId, count + 1);
    used += cost;
  }

  const text = selected
    .map((chunk, i) => renderChunk(chunk, i + 1))
    .join("\n\n---\n\n");

  return {
    chunks: selected,
    text,
    estimatedTokens: used,
    droppedCount: chunks.length - selected.length,
  };
}

/**
 * Renders one chunk with its citation label and provenance.
 *
 * Content passes through secret redaction as defence in depth: file-level
 * detection runs at ingestion, but a PDF quoting a credential could still
 * reach here, and this is the last point before it leaves for the provider.
 */
function renderChunk(chunk: RetrievedChunk, label: number): string {
  const header = [
    `[${label}]`,
    chunk.documentTitle,
    `(${formatSourceType(chunk.sourceType)})`,
  ].join(" ");

  const location = formatLocation(chunk);
  const locationLine =
    location && location !== chunk.documentTitle ? `Location: ${location}\n` : "";

  return `${header}\n${locationLine}\n${redactSecrets(chunk.content)}`;
}

export function formatSourceType(sourceType: string): string {
  switch (sourceType) {
    case "GITHUB": return "GitHub";
    case "GOOGLE_DRIVE": return "Google Drive";
    case "UPLOAD": return "Upload";
    case "URL": return "URL";
    default: return sourceType;
  }
}
