/**
 * Repository file filtering (spec §7).
 *
 * Two independent decisions:
 *   1. Should this path be walked at all? (ignore patterns)
 *   2. Is this file worth indexing? (priority extensions and known filenames)
 *
 * Both lists are configurable per source, so a project with unusual layout is
 * not stuck with the defaults.
 */

export const DEFAULT_IGNORE_PATTERNS = [
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".svelte-kit",
  "dist",
  "build",
  "out",
  "target",
  "vendor",
  "coverage",
  ".cache",
  ".turbo",
  "__pycache__",
  ".venv",
  "venv",
  ".idea",
  ".vscode",
  ".env",
  ".env.*",
  "*.lock",
  "*.min.js",
  "*.min.css",
  "*.map",
  // Binary and media: no extractable text, pure API cost.
  "*.png", "*.jpg", "*.jpeg", "*.gif", "*.svg", "*.ico", "*.webp", "*.bmp",
  "*.mp4", "*.mov", "*.avi", "*.mp3", "*.wav", "*.ogg",
  "*.zip", "*.tar", "*.gz", "*.rar", "*.7z",
  "*.pdf", "*.woff", "*.woff2", "*.ttf", "*.eot", "*.otf",
  "*.so", "*.dll", "*.dylib", "*.exe", "*.bin", "*.wasm",
  "*.pyc", "*.class", "*.o", "*.a",
  "*.db", "*.sqlite", "*.sqlite3",
];

/** Extensions worth indexing, roughly in order of usefulness for questions. */
export const PRIORITY_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts",
  "py", "java", "cpp", "cc", "c", "h", "hpp", "go", "rs", "rb", "php", "cs",
  "kt", "swift", "scala", "sh", "bash",
  "sql", "graphql", "gql", "prisma",
  "json", "yaml", "yml", "toml",
  "md", "mdx", "rst", "txt",
  "css", "scss", "less", "html", "vue", "svelte",
]);

/** Extensionless or specially-named files that are still worth indexing. */
export const IMPORTANT_FILENAMES = new Set([
  "readme", "readme.md", "license", "contributing.md", "changelog.md",
  "dockerfile", "docker-compose.yml", "docker-compose.yaml",
  "makefile", "package.json", "tsconfig.json", "schema.prisma",
  "requirements.txt", "pyproject.toml", "cargo.toml", "go.mod",
  "pom.xml", "build.gradle", ".gitignore",
]);

/**
 * Compiles a glob-ish pattern into a matcher.
 *
 * Only `*` is supported, which covers every pattern in practice and avoids
 * shipping a glob library for this.
 */
function toMatcher(pattern: string): (path: string) => boolean {
  if (pattern.includes("*")) {
    const source = pattern
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^/]*");
    const regex = new RegExp(`^${source}$`);
    // A wildcard pattern matches the basename, so *.png catches src/a/b.png.
    return (path) => regex.test(path.split("/").pop() ?? path);
  }

  // A plain name matches any path segment, so "dist" catches src/dist/x.js.
  return (path) => path.split("/").includes(pattern);
}

export function createIgnoreFilter(patterns: string[] = DEFAULT_IGNORE_PATTERNS) {
  const matchers = patterns.map(toMatcher);
  return (path: string): boolean => matchers.some((match) => match(path));
}

export function getExtension(path: string): string {
  const base = path.split("/").pop() ?? path;
  const parts = base.split(".");
  return parts.length > 1 ? parts.pop()!.toLowerCase() : "";
}

export interface FileFilterOptions {
  ignorePatterns?: string[];
  maxFileBytes?: number;
}

export interface FilterDecision {
  include: boolean;
  reason?: string;
}

/** Decides whether one repository file should be indexed. */
export function shouldIndexFile(
  path: string,
  sizeBytes: number,
  options: FileFilterOptions = {},
): FilterDecision {
  const isIgnored = createIgnoreFilter(
    options.ignorePatterns ?? DEFAULT_IGNORE_PATTERNS,
  );

  if (isIgnored(path)) {
    return { include: false, reason: "Matched an ignore pattern" };
  }

  // A very large text file is almost always generated (a lockfile, a bundled
  // dump); indexing it costs many embeddings for little retrieval value.
  const maxBytes = options.maxFileBytes ?? 500_000;
  if (sizeBytes > maxBytes) {
    return {
      include: false,
      reason: `Larger than ${Math.round(maxBytes / 1000)} KB`,
    };
  }

  if (sizeBytes === 0) {
    return { include: false, reason: "Empty file" };
  }

  const basename = (path.split("/").pop() ?? path).toLowerCase();
  if (IMPORTANT_FILENAMES.has(basename)) return { include: true };

  const extension = getExtension(path);
  if (!extension) {
    return { include: false, reason: "No recognised file type" };
  }
  if (!PRIORITY_EXTENSIONS.has(extension)) {
    return { include: false, reason: `.${extension} is not indexed` };
  }

  return { include: true };
}
