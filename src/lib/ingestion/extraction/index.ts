import matter from "gray-matter";
import {
  CODE_EXTENSIONS,
  ExtractionError,
  getExtension,
  type ExtractionResult,
} from "./types";

/**
 * Text extraction (spec §5).
 *
 * Each format is normalized into plain text plus whatever structure survives.
 * Failures raise ExtractionError with a message written for the person who
 * uploaded the file, and a suggestion where one exists (spec §37).
 */

export async function extractContent(
  buffer: Buffer,
  filename: string,
): Promise<ExtractionResult> {
  const extension = getExtension(filename);

  switch (extension) {
    case "pdf":
      return extractPdf(buffer, filename);
    case "docx":
      return extractDocx(buffer, filename);
    case "csv":
    case "tsv":
      return extractDelimited(buffer, extension);
    case "json":
    case "jsonc":
      return extractJson(buffer);
    case "md":
    case "mdx":
      return extractMarkdown(buffer);
    default:
      return extractPlainText(buffer, extension);
  }
}

// ---------------------------------------------------------------------------

async function extractPdf(
  buffer: Buffer,
  filename: string,
): Promise<ExtractionResult> {
  const { PDFParse } = await import("pdf-parse");

  let parser: InstanceType<typeof PDFParse> | undefined;
  try {
    parser = new PDFParse({ data: new Uint8Array(buffer) });
    const result = await parser.getText();

    // pdf-parse names the page index `num`.
    const pages = (result.pages ?? [])
      .map((page, i) => ({
        pageNumber: page.num ?? i + 1,
        text: (page.text ?? "").trim(),
      }))
      .filter((page) => page.text.length > 0);

    const text = pages.length > 0
      ? pages.map((p) => p.text).join("\n\n")
      : (result.text ?? "").trim();

    // A PDF of scanned images parses successfully but yields nothing. That is
    // the single most common upload failure, so it gets a specific message
    // rather than a generic "extraction failed" (spec §37).
    if (text.trim().length === 0) {
      throw new ExtractionError(
        "PDF produced no extractable text",
        `No selectable text could be found in ${filename}.`,
        "The file may contain scanned images rather than text. Try an OCR-processed version.",
      );
    }

    return {
      text,
      pages: pages.length > 0 ? pages : undefined,
      kind: "prose",
      metadata: { pageCount: result.total ?? pages.length },
    };
  } catch (error) {
    if (error instanceof ExtractionError) throw error;

    const message = error instanceof Error ? error.message : String(error);

    if (/password|encrypt/i.test(message)) {
      throw new ExtractionError(
        message,
        `${filename} is password protected.`,
        "Remove the password and upload it again.",
      );
    }

    throw new ExtractionError(
      message,
      `${filename} could not be read as a PDF.`,
      "The file may be corrupt or not actually a PDF.",
    );
  } finally {
    // The parser holds a worker; leaking it exhausts the pool over many uploads.
    await parser?.destroy().catch(() => {});
  }
}

/**
 * mammoth ships convertToMarkdown at runtime but omits it from its type
 * definitions, so the signature is declared here rather than reaching for
 * `any` and losing type safety at the call site.
 */
interface MammothResult {
  value: string;
  messages: Array<{ type: string; message: string }>;
}

async function extractDocx(
  buffer: Buffer,
  filename: string,
): Promise<ExtractionResult> {
  const mammoth = (await import("mammoth")) as unknown as {
    convertToMarkdown(input: { buffer: Buffer }): Promise<MammothResult>;
  };

  try {
    // Markdown conversion preserves heading structure, which the prose chunker
    // uses to record which section each chunk came from.
    const { value, messages } = await mammoth.convertToMarkdown({ buffer });
    const text = value.trim();

    if (text.length === 0) {
      throw new ExtractionError(
        "DOCX produced no text",
        `${filename} appears to be empty.`,
      );
    }

    return {
      text,
      kind: "prose",
      metadata: {
        warnings: messages.filter((m) => m.type === "warning").length,
      },
    };
  } catch (error) {
    if (error instanceof ExtractionError) throw error;
    throw new ExtractionError(
      error instanceof Error ? error.message : String(error),
      `${filename} could not be read as a Word document.`,
      "Only .docx is supported. Older .doc files must be converted first.",
    );
  }
}

function extractMarkdown(buffer: Buffer): ExtractionResult {
  const raw = decodeText(buffer);

  // Front matter is metadata, not prose; indexing it as content pollutes
  // retrieval with YAML keys.
  const { content, data } = matter(raw);

  return {
    text: content.trim(),
    kind: "prose",
    metadata: { frontMatter: Object.keys(data).length > 0 ? data : undefined },
  };
}

function extractJson(buffer: Buffer): ExtractionResult {
  const raw = decodeText(buffer);

  try {
    // Re-serialising with indentation gives the chunker stable line
    // boundaries even when the source was minified.
    const parsed = JSON.parse(raw) as unknown;
    return {
      text: JSON.stringify(parsed, null, 2),
      kind: "data",
      metadata: { valid: true },
    };
  } catch {
    // Invalid JSON is still worth indexing as text — a config file with a
    // trailing comma should not be silently dropped.
    return { text: raw, kind: "data", metadata: { valid: false } };
  }
}

function extractDelimited(buffer: Buffer, extension: string): ExtractionResult {
  const raw = decodeText(buffer);
  const delimiter = extension === "tsv" ? "\t" : ",";
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { text: "", kind: "data", metadata: { rows: 0 } };
  }

  // Rendering each row as "column: value" makes tabular data retrievable —
  // a bare CSV row embeds poorly because the header is far from the value.
  const header = splitRow(lines[0], delimiter);
  const rows = lines.slice(1);

  const rendered = rows.map((line, i) => {
    const cells = splitRow(line, delimiter);
    const pairs = header
      .map((column, index) => {
        const value = cells[index] ?? "";
        return value.trim().length > 0 ? `${column}: ${value}` : null;
      })
      .filter(Boolean);
    return `Row ${i + 1} — ${pairs.join(" | ")}`;
  });

  return {
    text: [`Columns: ${header.join(", ")}`, "", ...rendered].join("\n"),
    kind: "data",
    metadata: { rows: rows.length, columns: header.length },
  };
}

/** Minimal CSV row splitter honouring quoted fields containing delimiters. */
function splitRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  cells.push(current.trim());
  return cells;
}

function extractPlainText(buffer: Buffer, extension: string): ExtractionResult {
  const text = decodeText(buffer);
  return {
    text,
    kind: CODE_EXTENSIONS.has(extension) ? "code" : "prose",
    metadata: {},
  };
}

/**
 * Decodes a buffer as UTF-8, stripping a BOM.
 *
 * Rejects binary content: a stray .bin renamed to .txt would otherwise be
 * embedded as mojibake, wasting API calls and polluting retrieval.
 */
function decodeText(buffer: Buffer): string {
  // A NUL byte in the first block is a reliable binary signal; text files
  // essentially never contain one.
  const probe = buffer.subarray(0, Math.min(buffer.length, 8192));
  if (probe.includes(0)) {
    throw new ExtractionError(
      "Binary content detected",
      "This file appears to be binary rather than text.",
      "Only text-based files can be indexed.",
    );
  }

  let text = buffer.toString("utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  return text.replace(/\r\n/g, "\n").trim();
}
