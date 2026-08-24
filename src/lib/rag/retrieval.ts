import { getConfig } from "@/lib/config";
import { getAIProvider } from "@/lib/ai/factory";
import type { AIProvider } from "@/lib/ai/provider";
import {
  searchByKeyword,
  searchByVector,
  type VectorSearchFilters,
} from "@/lib/db/vector";
import { logger } from "@/lib/observability/logger";

/**
 * Hybrid knowledge retrieval (spec §12).
 *
 * This service is deliberately independent of the LLM: it takes a query and
 * returns ranked chunks. The RAG pipeline composes it with the AI provider,
 * but search, the Knowledge explorer, and future features can use it alone.
 */

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  content: string;

  /** Fused final score, comparable only within one result set. */
  score: number;
  /** Component scores, retained for debugging and the search UI. */
  semanticScore: number;
  keywordScore: number;

  // Citation anchors.
  startLine: number | null;
  endLine: number | null;
  pageNumber: number | null;
  section: string | null;
  symbol: string | null;

  documentTitle: string;
  sourceType: string;
  itemPath: string | null;
  webUrl: string | null;
}

export interface RetrievalScope {
  sourceTypes?: string[];
  dataSourceIds?: string[];
  documentIds?: string[];
}

export interface RetrieveOptions {
  workspaceId: string;
  query: string;
  filters?: RetrievalScope;
  limit?: number;
  /** How many candidates each arm fetches before fusion. */
  candidates?: number;
  /**
   * Provider to embed the query with. Defaults to the server provider; the
   * chat route passes the asking user's, so inference is billed to them.
   */
  provider?: AIProvider;
}

/**
 * Reciprocal Rank Fusion.
 *
 * Chosen over weighted score averaging because the two arms produce
 * incomparable scales: cosine similarity sits in a narrow band near 1, while
 * ts_rank is unbounded and corpus-dependent. Normalising them against each
 * other requires tuning that breaks as the corpus grows. RRF uses only rank
 * position, so it is scale-free and stable.
 *
 * k=60 is the value from the original RRF paper; it damps the influence of
 * any single arm's top result without flattening the ranking.
 */
const RRF_K = 60;

export async function retrieveKnowledge(
  options: RetrieveOptions,
): Promise<RetrievedChunk[]> {
  const config = getConfig();
  const limit = options.limit ?? config.RETRIEVAL_LIMIT;
  const candidates = options.candidates ?? config.RETRIEVAL_CANDIDATES;

  const query = options.query.trim();
  if (query.length === 0) return [];

  const filters: VectorSearchFilters = {
    sourceTypes: options.filters?.sourceTypes,
    dataSourceIds: options.filters?.dataSourceIds,
    documentIds: options.filters?.documentIds,
  };

  const started = Date.now();

  // Both arms run concurrently; neither depends on the other.
  const [semanticResults, keywordResults] = await Promise.all([
    embedAndSearch(options.workspaceId, query, candidates, filters, options.provider),
    searchByKeyword({
      workspaceId: options.workspaceId,
      query,
      limit: candidates,
      filters,
    }).catch((err) => {
      // A malformed FTS query must not fail the whole retrieval; semantic
      // search alone still produces a usable answer.
      logger.warn("retrieval.keyword_failed", { err });
      return [];
    }),
  ]);

  const merged = new Map<string, RetrievedChunk>();

  semanticResults.forEach((row, rank) => {
    merged.set(row.chunkId, {
      chunkId: row.chunkId,
      documentId: row.documentId,
      content: row.content,
      score: 1 / (RRF_K + rank + 1),
      semanticScore: row.similarity,
      keywordScore: 0,
      startLine: row.startLine,
      endLine: row.endLine,
      pageNumber: row.pageNumber,
      section: row.section,
      symbol: row.symbol,
      documentTitle: row.documentTitle,
      sourceType: row.sourceType,
      itemPath: row.itemPath,
      webUrl: row.webUrl,
    });
  });

  keywordResults.forEach((row, rank) => {
    const contribution = 1 / (RRF_K + rank + 1);
    const existing = merged.get(row.chunkId);

    if (existing) {
      // Found by both arms — the strongest signal of relevance.
      existing.score += contribution;
      existing.keywordScore = Number(row.rank);
    } else {
      merged.set(row.chunkId, {
        chunkId: row.chunkId,
        documentId: row.documentId,
        content: row.content,
        score: contribution,
        semanticScore: 0,
        keywordScore: Number(row.rank),
        startLine: row.startLine,
        endLine: row.endLine,
        pageNumber: row.pageNumber,
        section: row.section,
        symbol: row.symbol,
        documentTitle: row.documentTitle,
        sourceType: row.sourceType,
        itemPath: row.itemPath,
        webUrl: row.webUrl,
      });
    }
  });

  const ranked = [...merged.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  logger.info("retrieval.complete", {
    workspaceId: options.workspaceId,
    semanticCount: semanticResults.length,
    keywordCount: keywordResults.length,
    returned: ranked.length,
    latencyMs: Date.now() - started,
  });

  return ranked;
}

async function embedAndSearch(
  workspaceId: string,
  query: string,
  limit: number,
  filters: VectorSearchFilters,
  override?: AIProvider,
) {
  try {
    const provider = override ?? getAIProvider();
    const { embeddings } = await provider.embed({ input: [prepareQuery(query)] });
    const embedding = embeddings[0];
    if (!embedding) return [];

    return await searchByVector({ workspaceId, embedding, limit, filters });
  } catch (err) {
    // If embedding fails, keyword search alone still answers. Degrading is
    // better than returning nothing.
    logger.warn("retrieval.semantic_failed", { err });
    return [];
  }
}

/**
 * E5-family models are trained with asymmetric "query:"/"passage:" prefixes
 * and lose accuracy without them. Applied only for those models so other
 * embedding models are unaffected.
 */
function prepareQuery(query: string): string {
  const model = getConfig().HF_EMBEDDING_MODEL.toLowerCase();
  if (model.includes("e5")) return `query: ${query}`;
  return query;
}

/** Matching passage-side prefix, used at ingestion time. */
export function preparePassage(text: string): string {
  const model = getConfig().HF_EMBEDDING_MODEL.toLowerCase();
  if (model.includes("e5")) return `passage: ${text}`;
  return text;
}
