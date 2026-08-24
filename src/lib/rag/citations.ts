import type { RetrievedChunk } from "./retrieval";

/**
 * Citation construction and mapping (spec §15).
 *
 * Every chunk placed in the prompt gets a stable [n] label. After generation,
 * the labels the model actually used are mapped back to their sources. A
 * citation the model invented (out of range, or never provided) is dropped
 * rather than rendered — an answer must never point at a source that was not
 * in its context.
 */

export interface CitationSource {
  /** 1-based label as it appears in the answer text. */
  index: number;
  chunkId: string;
  documentId: string;

  documentTitle: string;
  sourceType: string;

  /** Human-readable location, e.g. "src/auth.ts lines 42-87" or "Page 17". */
  location: string;

  path: string | null;
  startLine: number | null;
  endLine: number | null;
  pageNumber: number | null;
  section: string | null;
  symbol: string | null;
  webUrl: string | null;

  /** Excerpt shown in the citation preview. */
  excerpt: string;
}

const EXCERPT_LENGTH = 320;

/** Builds the human-readable location string for a chunk. */
export function formatLocation(chunk: RetrievedChunk): string {
  const parts: string[] = [];

  if (chunk.itemPath) parts.push(chunk.itemPath);

  if (chunk.symbol) parts.push(chunk.symbol);

  if (chunk.startLine != null && chunk.endLine != null) {
    parts.push(
      chunk.startLine === chunk.endLine
        ? `line ${chunk.startLine}`
        : `lines ${chunk.startLine}-${chunk.endLine}`,
    );
  }

  if (chunk.pageNumber != null) parts.push(`page ${chunk.pageNumber}`);

  if (parts.length === 0 && chunk.section) parts.push(chunk.section);

  return parts.join(" · ") || chunk.documentTitle;
}

/** Assigns [1..n] labels to the chunks selected for the prompt. */
export function buildCitationSources(chunks: RetrievedChunk[]): CitationSource[] {
  return chunks.map((chunk, i) => ({
    index: i + 1,
    chunkId: chunk.chunkId,
    documentId: chunk.documentId,
    documentTitle: chunk.documentTitle,
    sourceType: chunk.sourceType,
    location: formatLocation(chunk),
    path: chunk.itemPath,
    startLine: chunk.startLine,
    endLine: chunk.endLine,
    pageNumber: chunk.pageNumber,
    section: chunk.section,
    symbol: chunk.symbol,
    webUrl: chunk.webUrl,
    excerpt:
      chunk.content.length > EXCERPT_LENGTH
        ? `${chunk.content.slice(0, EXCERPT_LENGTH).trimEnd()}…`
        : chunk.content,
  }));
}

/** Finds every [n] reference in generated text. */
export function extractCitationIndices(text: string): number[] {
  const found = new Set<number>();

  // Matches [1] and grouped forms like [1, 2] or [1][2].
  for (const match of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
    for (const part of match[1].split(",")) {
      const n = Number.parseInt(part.trim(), 10);
      if (Number.isInteger(n) && n > 0) found.add(n);
    }
  }

  return [...found].sort((a, b) => a - b);
}

/**
 * Maps the citations used in an answer back to their sources.
 *
 * Indices outside the provided range are discarded: the model referring to
 * [7] when six sources were supplied is a hallucinated citation, and rendering
 * it would violate the promise that citations are real (spec §14).
 */
export function mapCitations(
  answer: string,
  sources: CitationSource[],
): { used: CitationSource[]; invalid: number[] } {
  const referenced = extractCitationIndices(answer);
  const byIndex = new Map(sources.map((s) => [s.index, s]));

  const used: CitationSource[] = [];
  const invalid: number[] = [];

  for (const index of referenced) {
    const source = byIndex.get(index);
    if (source) used.push(source);
    else invalid.push(index);
  }

  return { used, invalid };
}

/**
 * Removes citation markers that do not correspond to a real source, so an
 * invented reference never reaches the reader.
 */
export function stripInvalidCitations(
  answer: string,
  sources: CitationSource[],
): string {
  const valid = new Set(sources.map((s) => s.index));

  return answer.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (full, group: string) => {
    const kept = group
      .split(",")
      .map((p) => Number.parseInt(p.trim(), 10))
      .filter((n) => valid.has(n));

    if (kept.length === 0) return "";
    return `[${kept.join(", ")}]`;
  });
}
