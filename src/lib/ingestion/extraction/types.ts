/**
 * Text extraction contracts.
 *
 * An extractor turns a raw file into normalized text plus whatever structural
 * information survives the format — page boundaries for PDFs, nothing for a
 * plain text file. That structure is what later lets a citation say "page 17".
 */

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractionResult {
  text: string;
  /** Present only for paginated formats. */
  pages?: ExtractedPage[];
  metadata: Record<string, unknown>;
  /** Detected language/format hint, used to pick a chunker. */
  kind: "prose" | "code" | "data";
}

export class ExtractionError extends Error {
  readonly userMessage: string;
  readonly suggestion?: string;

  constructor(message: string, userMessage: string, suggestion?: string) {
    super(message);
    this.name = "ExtractionError";
    this.userMessage = userMessage;
    this.suggestion = suggestion;
  }
}

/** Extensions treated as source code, which get the code-aware chunker. */
export const CODE_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts",
  "py", "pyi", "java", "go", "rs", "rb", "php",
  "c", "h", "cpp", "cc", "cxx", "hpp", "hh", "cs",
  "sql", "sh", "bash", "zsh", "ps1",
  "css", "scss", "less", "html", "htm", "vue", "svelte",
  "yml", "yaml", "toml", "ini", "dockerfile", "gradle", "kt", "swift", "scala",
]);

export const TEXT_EXTENSIONS = new Set([
  "txt", "md", "mdx", "rst", "org", "log", "csv", "tsv", "json", "jsonc", "xml",
]);

/** Files Nexus can read. Anything else is rejected with a clear reason. */
export const SUPPORTED_EXTENSIONS = new Set([
  "pdf", "docx",
  ...CODE_EXTENSIONS,
  ...TEXT_EXTENSIONS,
]);

export function getExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;

  // Extensionless files with well-known names are still meaningful.
  const lower = base.toLowerCase();
  if (lower === "dockerfile") return "dockerfile";
  if (lower === "makefile") return "txt";
  if (lower === "readme") return "md";
  if (lower.startsWith(".")) return "txt";

  const parts = base.split(".");
  return parts.length > 1 ? parts.pop()!.toLowerCase() : "";
}

export function isSupported(filename: string): boolean {
  return SUPPORTED_EXTENSIONS.has(getExtension(filename));
}
