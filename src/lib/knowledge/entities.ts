import { prisma } from "@/lib/db/client";
import { getAIProvider } from "@/lib/ai/factory";
import type { AIProvider } from "@/lib/ai/provider";
import { logger } from "@/lib/observability/logger";
import { normalizeName, parseExtraction } from "./extraction-parser";

export { normalizeName, parseExtraction };

/**
 * Knowledge graph extraction (spec §18).
 *
 * Concepts are pulled from indexed content by the model, then merged across
 * documents so the same concept mentioned in three places becomes one node
 * with three mentions.
 *
 * Deliberately simple: no ontology, no entity resolution beyond name
 * normalisation. The spec says not to over-engineer the first version, and a
 * graph nobody can interpret is worse than a small honest one.
 */

const EXTRACTION_PROMPT = `Extract the key technical concepts, technologies, and topics from the text below.

Rules:
- Return 3 to 8 concepts, the most significant ones only.
- Use the canonical name of a concept ("PostgreSQL", not "the postgres database").
- Prefer specific concepts over generic ones. Skip words like "system", "data", "code".
- Also identify relationships between the concepts you listed.

Reply with JSON only, no prose, in exactly this shape:
{"entities":[{"name":"...","type":"technology|concept|component|topic"}],"relations":[{"source":"...","target":"...","type":"uses|part_of|related_to|implements"}]}

Text:
`;

/** Extracts and stores concepts for one document. */
export async function extractEntitiesForDocument(
  documentId: string,
  provider?: AIProvider,
): Promise<number> {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    select: {
      id: true,
      workspaceId: true,
      title: true,
      currentVersion: { select: { content: true } },
    },
  });

  if (!document?.currentVersion) return 0;

  // Only the opening slice is sent: concepts cluster early in a document, and
  // sending the whole thing would multiply cost for little gain (spec §39).
  const sample = document.currentVersion.content.slice(0, 4000);
  if (sample.trim().length < 200) return 0;

  const ai = provider ?? getAIProvider();
  const { content } = await ai.chat({
    messages: [{ role: "user", content: EXTRACTION_PROMPT + sample }],
    temperature: 0.1,
    maxTokens: 600,
  });

  const { entities, relations } = parseExtraction(content);
  if (entities.length === 0) return 0;

  const idByNormalized = new Map<string, string>();

  for (const entity of entities) {
    const normalized = normalizeName(entity.name);

    const record = await prisma.knowledgeEntity.upsert({
      where: {
        workspaceId_normalizedName: {
          workspaceId: document.workspaceId,
          normalizedName: normalized,
        },
      },
      create: {
        workspaceId: document.workspaceId,
        name: entity.name,
        normalizedName: normalized,
        type: entity.type,
        mentionCount: 1,
      },
      update: {},
      select: { id: true },
    });

    idByNormalized.set(normalized, record.id);

    // A mention is per document, so re-running extraction does not inflate the
    // count for a document already counted.
    const mention = await prisma.entityMention.upsert({
      where: {
        entityId_documentId: { entityId: record.id, documentId: document.id },
      },
      create: { entityId: record.id, documentId: document.id },
      update: {},
      select: { id: true },
    });

    if (mention) {
      const total = await prisma.entityMention.count({
        where: { entityId: record.id },
      });
      await prisma.knowledgeEntity.update({
        where: { id: record.id },
        data: { mentionCount: total },
      });
    }
  }

  for (const relation of relations) {
    const sourceId = idByNormalized.get(normalizeName(relation.source));
    const targetId = idByNormalized.get(normalizeName(relation.target));
    if (!sourceId || !targetId) continue;

    await prisma.knowledgeRelation.upsert({
      where: {
        sourceId_targetId_type: { sourceId, targetId, type: relation.type },
      },
      create: { sourceId, targetId, type: relation.type, confidence: 0.6 },
      update: {},
    });
  }

  logger.info("knowledge.entities_extracted", {
    documentId,
    entities: entities.length,
    relations: relations.length,
  });

  return entities.length;
}

/** Extracts concepts across a workspace, skipping documents already covered. */
export async function extractWorkspaceEntities(
  workspaceId: string,
  options: {
    limit?: number;
    provider?: AIProvider;
    onProgress?: (done: number, total: number) => Promise<void>;
  } = {},
): Promise<{ processed: number; entities: number }> {
  const documents = await prisma.document.findMany({
    where: {
      workspaceId,
      status: "INDEXED",
      mentions: { none: {} },
    },
    select: { id: true },
    take: options.limit ?? 40,
  });

  let entities = 0;
  for (const [index, document] of documents.entries()) {
    try {
      entities += await extractEntitiesForDocument(document.id, options.provider);
    } catch (error) {
      // One failed document must not abort the whole run.
      logger.warn("knowledge.extraction_failed", { documentId: document.id, error });
    }
    await options.onProgress?.(index + 1, documents.length);
  }

  return { processed: documents.length, entities };
}
