/**
 * Chunking contracts.
 *
 * A chunk carries the anchors needed to build a precise citation (spec §8,
 * §15). Which anchors are populated depends on the source: line ranges and
 * symbols for code, page numbers for PDFs, heading paths for markdown.
 */

export interface ChunkAnchor {
  startLine?: number;
  endLine?: number;
  pageNumber?: number;
  /** Heading path, e.g. "Architecture > Authentication". */
  section?: string;
  /** Enclosing function/class name for code. */
  symbol?: string;
}

export interface Chunk extends ChunkAnchor {
  content: string;
  index: number;
  tokenCount: number;
  metadata?: Record<string, unknown>;
}

export interface ChunkOptions {
  /** Target chunk size in characters. */
  chunkSize?: number;
  /** Character overlap between adjacent chunks, to preserve context at seams. */
  overlap?: number;
}

/**
 * Rough token estimate. Deliberately an approximation used only for context
 * budgeting; it is never presented to the user as a real token count.
 *
 * ~4 characters per token is the usual English heuristic; code trends denser,
 * so we use 3.5 to avoid underestimating and overflowing the budget.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}
