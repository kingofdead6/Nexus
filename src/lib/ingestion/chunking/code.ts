import { type Chunk, type ChunkOptions, estimateTokens } from "./types";

/**
 * Code-aware chunker (spec §8).
 *
 * Code is not prose: splitting mid-function destroys the unit a developer
 * actually asks about. This chunker finds top-level symbol boundaries and
 * keeps each function/class intact where it fits, recording the symbol name
 * and line range so an answer can cite "auth.service.ts lines 42–87".
 *
 * Deliberately regex/brace-based rather than a full parser: a real AST per
 * language would mean shipping a parser for each, and the failure mode here is
 * graceful — an unrecognised construct falls back to line-window chunking,
 * which still carries correct line numbers.
 */

const DEFAULT_CODE_SIZE = 1600;

export type Language =
  | "typescript" | "javascript" | "python" | "java" | "go" | "rust"
  | "c" | "cpp" | "csharp" | "ruby" | "php" | "sql" | "css" | "html"
  | "json" | "yaml" | "shell" | "markdown" | "text";

const EXTENSION_LANGUAGE: Record<string, Language> = {
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  py: "python", pyi: "python",
  java: "java",
  go: "go",
  rs: "rust",
  c: "c", h: "c",
  cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp",
  cs: "csharp",
  rb: "ruby",
  php: "php",
  sql: "sql",
  css: "css", scss: "css", less: "css",
  html: "html", htm: "html",
  json: "json", jsonc: "json",
  yaml: "yaml", yml: "yaml",
  sh: "shell", bash: "shell", zsh: "shell",
  md: "markdown", mdx: "markdown",
};

export function detectLanguage(path: string): Language {
  const ext = path.split(".").pop()?.toLowerCase();
  if (!ext) return "text";
  return EXTENSION_LANGUAGE[ext] ?? "text";
}

/**
 * Patterns that mark the start of a named, citable symbol. Anchored to line
 * start (allowing indentation and common modifiers) to avoid matching
 * occurrences inside expressions or strings.
 */
const SYMBOL_PATTERNS: Partial<Record<Language, RegExp[]>> = {
  typescript: [
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/,
    /^\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
    /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function|\([^)]*\)\s*(?::[^=]*)?=>|[A-Za-z_$][\w$]*\s*=>)/,
    /^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/,
    /^\s*(?:public|private|protected|static|readonly|async|\*)*\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{;]+)?\{/,
  ],
  python: [
    /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/,
    /^\s*class\s+([A-Za-z_]\w*)/,
  ],
  java: [
    /^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:abstract\s+)?class\s+([A-Za-z_]\w*)/,
    /^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?[\w<>\[\],\s]+\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*(?:throws[\w\s,]+)?\{/,
    /^\s*(?:public\s+)?interface\s+([A-Za-z_]\w*)/,
  ],
  go: [
    /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
    /^type\s+([A-Za-z_]\w*)/,
  ],
  rust: [
    /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/,
    /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|impl)\s+([A-Za-z_]\w*)/,
  ],
  c: [/^\s*[\w*\s]+\s+\*?([A-Za-z_]\w*)\s*\([^;]*\)\s*\{/],
  cpp: [
    /^\s*(?:template\s*<[^>]*>\s*)?(?:class|struct)\s+([A-Za-z_]\w*)/,
    /^\s*[\w:*&<>\s]+\s+\*?([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:const\s*)?\{/,
  ],
  csharp: [
    /^\s*(?:public|private|protected|internal)?\s*(?:static\s+)?(?:partial\s+)?(?:class|struct|interface|record)\s+([A-Za-z_]\w*)/,
    /^\s*(?:public|private|protected|internal)?\s*(?:static\s+)?(?:async\s+)?[\w<>\[\],\s]+\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*\{/,
  ],
  ruby: [/^\s*(?:def|class|module)\s+([A-Za-z_][\w.:]*)/],
  php: [
    /^\s*(?:abstract\s+|final\s+)?class\s+([A-Za-z_]\w*)/,
    /^\s*(?:public|private|protected|static|\s)*function\s+([A-Za-z_]\w*)/,
  ],
  sql: [
    /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|FUNCTION|PROCEDURE|INDEX)\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([\w.]+)/i,
  ],
};

SYMBOL_PATTERNS.javascript = SYMBOL_PATTERNS.typescript;

interface SymbolRegion {
  symbol?: string;
  startLine: number;
  endLine: number;
}

/** Extracts import lines, which give a chunk useful dependency context. */
function extractImports(lines: string[], language: Language): string[] {
  const patterns: Partial<Record<Language, RegExp>> = {
    typescript: /^\s*(?:import\s|export\s+(?:\*|\{).*\sfrom\s|const\s+\w+\s*=\s*require\()/,
    javascript: /^\s*(?:import\s|export\s+(?:\*|\{).*\sfrom\s|const\s+\w+\s*=\s*require\()/,
    python: /^\s*(?:import\s|from\s+[\w.]+\s+import\s)/,
    java: /^\s*import\s/,
    go: /^\s*(?:import\s|\t"[^"]+"$)/,
    rust: /^\s*use\s/,
    php: /^\s*(?:use|require|include)/,
  };

  const pattern = patterns[language];
  if (!pattern) return [];

  // Imports live at the top of a file; scanning the whole file would pick up
  // dynamic imports buried in function bodies.
  return lines.slice(0, 60).filter((line) => pattern.test(line));
}

/**
 * Finds symbol regions by locating symbol-start lines and extending each to
 * the next one. For brace languages the region end is refined by brace
 * balance; for indentation languages (Python) by dedent.
 */
function findRegions(lines: string[], language: Language): SymbolRegion[] {
  const patterns = SYMBOL_PATTERNS[language];
  if (!patterns) return [];

  const starts: Array<{ line: number; symbol: string; indent: number }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("//") || line.trim().startsWith("#")) continue;

    for (const pattern of patterns) {
      const match = pattern.exec(line);
      if (match?.[1]) {
        starts.push({
          line: i,
          symbol: match[1],
          indent: line.length - line.trimStart().length,
        });
        break;
      }
    }
  }

  if (starts.length === 0) return [];

  const isIndentLanguage = language === "python";
  const regions: SymbolRegion[] = [];

  for (let s = 0; s < starts.length; s++) {
    const start = starts[s];
    let end: number;

    if (isIndentLanguage) {
      // Extend while lines are blank or indented deeper than the definition.
      end = start.line;
      for (let i = start.line + 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() === "") continue;
        const indent = line.length - line.trimStart().length;
        if (indent <= start.indent) break;
        end = i;
      }
    } else {
      // Balance braces from the definition line.
      let depth = 0;
      let seenOpen = false;
      end = start.line;

      for (let i = start.line; i < lines.length; i++) {
        const stripped = lines[i]
          .replace(/\\./g, "")
          .replace(/"(?:[^"\\]|\\.)*"/g, '""')
          .replace(/'(?:[^'\\]|\\.)*'/g, "''")
          .replace(/`(?:[^`\\]|\\.)*`/g, "``")
          .replace(/\/\/.*$/, "");

        for (const ch of stripped) {
          if (ch === "{") { depth++; seenOpen = true; }
          else if (ch === "}") depth--;
        }

        end = i;
        if (seenOpen && depth <= 0) break;

        // A declaration with no body (interface member, type alias) ends at
        // the first terminating semicolon.
        if (!seenOpen && /;\s*$/.test(stripped)) break;
      }
    }

    regions.push({ symbol: start.symbol, startLine: start.line + 1, endLine: end + 1 });
  }

  return regions;
}

export interface CodeChunkOptions extends ChunkOptions {
  path?: string;
  language?: Language;
}

export function chunkCode(source: string, options: CodeChunkOptions = {}): Chunk[] {
  const chunkSize = options.chunkSize ?? DEFAULT_CODE_SIZE;
  const normalized = source.replace(/\r\n/g, "\n");
  if (normalized.trim().length === 0) return [];

  const language =
    options.language ?? (options.path ? detectLanguage(options.path) : "text");
  const lines = normalized.split("\n");
  const imports = extractImports(lines, language);
  const importContext = imports.length > 0 ? imports.join("\n") : undefined;

  const chunks: Chunk[] = [];

  const emit = (startLine: number, endLine: number, symbol?: string) => {
    const body = lines.slice(startLine - 1, endLine).join("\n");
    if (body.trim().length === 0) return;

    // Oversized symbol bodies are split by line window, preserving real line
    // numbers so citations stay accurate.
    if (body.length > chunkSize * 1.5) {
      const linesPerChunk = Math.max(
        10,
        Math.floor((chunkSize / Math.max(1, body.length / (endLine - startLine + 1)))),
      );
      for (let start = startLine; start <= endLine; start += linesPerChunk) {
        const stop = Math.min(start + linesPerChunk - 1, endLine);
        const piece = lines.slice(start - 1, stop).join("\n");
        if (piece.trim().length === 0) continue;
        chunks.push({
          content: piece,
          index: chunks.length,
          tokenCount: estimateTokens(piece),
          startLine: start,
          endLine: stop,
          symbol,
          metadata: {
            language,
            ...(options.path ? { path: options.path } : {}),
            ...(importContext ? { imports: importContext } : {}),
            partial: true,
          },
        });
      }
      return;
    }

    chunks.push({
      content: body,
      index: chunks.length,
      tokenCount: estimateTokens(body),
      startLine,
      endLine,
      symbol,
      metadata: {
        language,
        ...(options.path ? { path: options.path } : {}),
        ...(importContext ? { imports: importContext } : {}),
      },
    });
  };

  const regions = findRegions(lines, language);

  if (regions.length === 0) {
    // No recognised symbols: fall back to line windows sized to the budget.
    const avgLineLength = normalized.length / lines.length || 1;
    const linesPerChunk = Math.max(20, Math.floor(chunkSize / avgLineLength));
    for (let start = 1; start <= lines.length; start += linesPerChunk) {
      emit(start, Math.min(start + linesPerChunk - 1, lines.length));
    }
    return chunks.map((c, i) => ({ ...c, index: i }));
  }

  // Preamble before the first symbol (imports, module constants).
  if (regions[0].startLine > 1) {
    emit(1, regions[0].startLine - 1);
  }

  let cursor = 0;
  while (cursor < regions.length) {
    const region = regions[cursor];

    // Skip regions nested inside the previous one (class methods already
    // covered by the class body) to avoid duplicate content.
    if (cursor > 0) {
      const previous = regions[cursor - 1];
      if (region.startLine <= previous.endLine) {
        cursor++;
        continue;
      }
    }

    // One chunk per top-level symbol. Merging adjacent symbols would produce
    // slightly fewer embeddings, but it costs the symbol name on every merged
    // chunk — and "auth.service.ts → login, lines 42-87" is precisely the
    // citation the product promises (spec §8, §15). Granularity wins here.
    //
    // Nested regions (methods inside this class) are skipped by advancing
    // past every region that starts within the current one.
    const endLine = region.endLine;
    const symbol = region.symbol;

    let merged = 1;
    while (
      cursor + merged < regions.length &&
      regions[cursor + merged].startLine <= endLine
    ) {
      merged++;
    }

    // Very small adjacent symbols (one-line helpers, type aliases) are still
    // worth combining — below this threshold a chunk carries too little
    // context to retrieve well on its own.
    // A citation reads "auth.service.ts, login, lines 42-87" — the line range
    // and the symbol name must describe the SAME region, or the citation lies.
    // So each named symbol is emitted at exactly its own bounds. Small
    // neighbours are not folded in: a tighter chunk that cites honestly beats
    // a fatter one that does not.
    emit(region.startLine, endLine, symbol);
    cursor += merged;
  }

  // Trailing content after the last symbol.
  const lastEnd = Math.max(...regions.map((r) => r.endLine));
  if (lastEnd < lines.length) {
    emit(lastEnd + 1, lines.length);
  }

  return chunks
    .sort((a, b) => (a.startLine ?? 0) - (b.startLine ?? 0))
    .map((c, i) => ({ ...c, index: i }));
}
