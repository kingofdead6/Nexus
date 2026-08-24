import { type Chunk, type ChunkOptions, estimateTokens } from "./types";

/**
 * Prose chunker.
 *
 * Splits on the largest natural boundary that fits: paragraphs first, then
 * sentences, then hard character breaks as a last resort. Tracks heading
 * context and line numbers so every chunk can cite its location.
 */

const DEFAULT_SIZE = 1200;
const DEFAULT_OVERLAP = 200;

interface Block {
  text: string;
  startLine: number;
  endLine: number;
  section?: string;
}

/** Splits text into paragraph blocks, carrying markdown heading context. */
function toBlocks(text: string): Block[] {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];

  // Heading stack indexed by markdown level, used to build "A > B > C".
  const headings: string[] = [];

  let current: string[] = [];
  let startLine = 1;

  const flush = (endLine: number) => {
    const body = current.join("\n").trim();
    if (body.length > 0) {
      blocks.push({
        text: body,
        startLine,
        endLine,
        section: headings.filter(Boolean).join(" > ") || undefined,
      });
    }
    current = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);

    if (heading) {
      flush(i);
      const level = heading[1].length;
      headings.length = level - 1;
      headings[level - 1] = heading[2].trim();
      startLine = i + 2;
      continue;
    }

    if (line.trim() === "") {
      flush(i);
      startLine = i + 2;
      continue;
    }

    if (current.length === 0) startLine = i + 1;
    current.push(line);
  }
  flush(lines.length);

  return blocks;
}

/** Sentence split that tolerates abbreviations and decimals reasonably well. */
function splitSentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z"'(\[])/);
  return parts.filter((p) => p.trim().length > 0);
}

/**
 * Hard-splits a string that exceeds the chunk size with no usable boundary.
 * Breaks on whitespace where one exists near the limit, so words are never
 * cut in half; falls back to a character cut only for unbroken runs.
 */
function hardSplit(text: string, size: number): string[] {
  const out: string[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    if (text.length - cursor <= size) {
      out.push(text.slice(cursor));
      break;
    }

    const window = text.slice(cursor, cursor + size);
    const boundary = window.search(/\s\S*$/);

    // Only honour the boundary if it keeps a reasonable amount of the window;
    // otherwise a long unbroken run would produce many tiny fragments.
    const cut = boundary > size * 0.5 ? boundary : size;
    out.push(text.slice(cursor, cursor + cut));
    cursor += cut;

    while (text[cursor] === " " || text[cursor] === "\t") cursor++;
  }

  return out;
}

export function chunkText(text: string, options: ChunkOptions = {}): Chunk[] {
  const chunkSize = options.chunkSize ?? DEFAULT_SIZE;
  const overlap = Math.min(options.overlap ?? DEFAULT_OVERLAP, Math.floor(chunkSize / 2));

  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length === 0) return [];

  const blocks = toBlocks(normalized);
  const chunks: Chunk[] = [];

  let buffer = "";
  let bufferStart = 1;
  let bufferEnd = 1;
  let bufferSection: string | undefined;

  const push = () => {
    const content = buffer.trim();
    if (content.length === 0) return;
    chunks.push({
      content,
      index: chunks.length,
      tokenCount: estimateTokens(content),
      startLine: bufferStart,
      endLine: bufferEnd,
      section: bufferSection,
    });
    buffer = "";
  };

  /** Carries the tail of the previous chunk forward, split on a word boundary. */
  const overlapTail = (text: string): string => {
    if (overlap <= 0 || text.length <= overlap) return "";
    const tail = text.slice(-overlap);
    const boundary = tail.search(/\s/);
    return boundary === -1 ? tail : tail.slice(boundary + 1);
  };

  for (const block of blocks) {
    // A single block larger than the budget must be broken down internally.
    const pieces =
      block.text.length > chunkSize ? splitSentences(block.text) : [block.text];

    for (const piece of pieces) {
      const units = piece.length > chunkSize ? hardSplit(piece, chunkSize) : [piece];

      for (const unit of units) {
        const candidate = buffer ? `${buffer}\n\n${unit}` : unit;

        if (candidate.length > chunkSize && buffer.length > 0) {
          push();
          const tail = overlapTail(chunks[chunks.length - 1]?.content ?? "");
          buffer = tail ? `${tail}\n\n${unit}` : unit;
          bufferStart = block.startLine;
          bufferSection = block.section;
        } else {
          if (buffer.length === 0) {
            bufferStart = block.startLine;
            bufferSection = block.section;
          }
          buffer = candidate;
        }
        bufferEnd = block.endLine;
      }
    }
  }
  push();

  return chunks;
}
