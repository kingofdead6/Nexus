/**
 * Parsing for knowledge-graph extraction (spec §18).
 *
 * Deliberately free of database and provider imports: this is pure text
 * handling over untrusted model output, and it must be testable without a
 * live database.
 */

export interface Extraction {
  entities: Array<{ name: string; type: string }>;
  relations: Array<{ source: string; target: string; type: string }>;
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Parses the model's reply, tolerating fenced code blocks and stray prose. */
export function parseExtraction(raw: string): Extraction {
  let text = raw.trim();

  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  if (fence) text = fence[1].trim();

  // The model sometimes prefixes a sentence; take the outermost JSON object.
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return { entities: [], relations: [] };

  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as Partial<Extraction>;

    const seen = new Set<string>();
    const entities = (parsed.entities ?? [])
      .filter((e) => typeof e?.name === "string" && e.name.trim().length > 1)
      .map((e) => ({
        name: e.name.trim().slice(0, 80),
        type: typeof e.type === "string" ? e.type : "concept",
      }))
      // The model occasionally repeats a concept in different casing; keeping
      // both would create two nodes for one idea.
      .filter((e) => {
        const key = normalizeName(e.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12);

    const names = new Set(entities.map((e) => normalizeName(e.name)));

    // Drop relations referring to entities that were not extracted; a dangling
    // edge would render as a node with no identity.
    const relations = (parsed.relations ?? [])
      .filter(
        (r) =>
          typeof r?.source === "string" &&
          typeof r?.target === "string" &&
          names.has(normalizeName(r.source)) &&
          names.has(normalizeName(r.target)) &&
          normalizeName(r.source) !== normalizeName(r.target),
      )
      .map((r) => ({
        source: r.source.trim(),
        target: r.target.trim(),
        type: typeof r.type === "string" ? r.type : "related_to",
      }))
      .slice(0, 20);

    return { entities, relations };
  } catch {
    return { entities: [], relations: [] };
  }
}

