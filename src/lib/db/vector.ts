import { Prisma } from "@prisma/client";
import { prisma } from "./client";

/**
 * pgvector access.
 *
 * Prisma cannot type the `vector` column, so these are raw queries. Every one
 * uses parameter binding — the embedding is passed as a bound string, never
 * interpolated, so a malformed vector cannot become SQL.
 */

/** Serialises a JS number array into pgvector's literal format. */
export function toVectorLiteral(embedding: number[]): string {
  // Guard against NaN/Infinity, which Postgres rejects with an opaque error.
  for (const value of embedding) {
    if (!Number.isFinite(value)) {
      throw new Error("Embedding contains a non-finite value");
    }
  }
  return `[${embedding.join(",")}]`;
}

export interface VectorSearchRow {
  chunkId: string;
  documentId: string;
  content: string;
  similarity: number;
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

export interface VectorSearchFilters {
  /** Restricts to specific source types, e.g. only GITHUB. */
  sourceTypes?: string[];
  /** Restricts to specific data sources, e.g. one repository. */
  dataSourceIds?: string[];
  /** Restricts to specific documents. */
  documentIds?: string[];
}

/**
 * Semantic search over chunk embeddings, scoped to one workspace.
 *
 * The workspace filter is applied in SQL rather than in application code so
 * that cross-workspace leakage is impossible even if a caller forgets to
 * check (spec §23).
 */
export async function searchByVector(params: {
  workspaceId: string;
  embedding: number[];
  limit: number;
  filters?: VectorSearchFilters;
}): Promise<VectorSearchRow[]> {
  const { workspaceId, embedding, limit, filters = {} } = params;

  const conditions: Prisma.Sql[] = [
    Prisma.sql`d."workspaceId" = ${workspaceId}`,
    Prisma.sql`d."status" = 'INDEXED'::"DocumentStatus"`,
    // Only chunks belonging to the document's CURRENT version are searchable;
    // superseded versions stay in the table for citation history.
    Prisma.sql`c."versionId" = d."currentVersionId"`,
  ];

  if (filters.sourceTypes?.length) {
    conditions.push(
      Prisma.sql`d."sourceType"::text IN (${Prisma.join(filters.sourceTypes)})`,
    );
  }
  if (filters.dataSourceIds?.length) {
    conditions.push(
      Prisma.sql`i."dataSourceId" IN (${Prisma.join(filters.dataSourceIds)})`,
    );
  }
  if (filters.documentIds?.length) {
    conditions.push(Prisma.sql`d."id" IN (${Prisma.join(filters.documentIds)})`);
  }

  const where = Prisma.join(conditions, " AND ");
  const vector = toVectorLiteral(embedding);

  return prisma.$queryRaw<VectorSearchRow[]>`
    SELECT
      c."id"          AS "chunkId",
      c."documentId"  AS "documentId",
      c."content"     AS "content",
      1 - (e."embedding" <=> ${vector}::vector) AS "similarity",
      c."startLine"   AS "startLine",
      c."endLine"     AS "endLine",
      c."pageNumber"  AS "pageNumber",
      c."section"     AS "section",
      c."symbol"      AS "symbol",
      d."title"       AS "documentTitle",
      d."sourceType"::text AS "sourceType",
      i."path"        AS "itemPath",
      i."webUrl"      AS "webUrl"
    FROM "chunk_embeddings" e
    JOIN "document_chunks" c ON c."id" = e."chunkId"
    JOIN "documents" d       ON d."id" = c."documentId"
    LEFT JOIN "data_source_items" i ON i."id" = d."dataSourceItemId"
    WHERE ${where}
    ORDER BY e."embedding" <=> ${vector}::vector
    LIMIT ${limit}
  `;
}

export interface KeywordSearchRow extends Omit<VectorSearchRow, "similarity"> {
  rank: number;
}

/**
 * Keyword search using PostgreSQL full-text search over the generated
 * tsvector column (spec §12).
 */
export async function searchByKeyword(params: {
  workspaceId: string;
  query: string;
  limit: number;
  filters?: VectorSearchFilters;
}): Promise<KeywordSearchRow[]> {
  const { workspaceId, query, limit, filters = {} } = params;

  const conditions: Prisma.Sql[] = [
    Prisma.sql`d."workspaceId" = ${workspaceId}`,
    Prisma.sql`d."status" = 'INDEXED'::"DocumentStatus"`,
    Prisma.sql`c."versionId" = d."currentVersionId"`,
    Prisma.sql`c."content_tsv" @@ websearch_to_tsquery('english', ${query})`,
  ];

  if (filters.sourceTypes?.length) {
    conditions.push(
      Prisma.sql`d."sourceType"::text IN (${Prisma.join(filters.sourceTypes)})`,
    );
  }
  if (filters.dataSourceIds?.length) {
    conditions.push(
      Prisma.sql`i."dataSourceId" IN (${Prisma.join(filters.dataSourceIds)})`,
    );
  }
  if (filters.documentIds?.length) {
    conditions.push(Prisma.sql`d."id" IN (${Prisma.join(filters.documentIds)})`);
  }

  const where = Prisma.join(conditions, " AND ");

  return prisma.$queryRaw<KeywordSearchRow[]>`
    SELECT
      c."id"         AS "chunkId",
      c."documentId" AS "documentId",
      c."content"    AS "content",
      ts_rank(c."content_tsv", websearch_to_tsquery('english', ${query})) AS "rank",
      c."startLine"  AS "startLine",
      c."endLine"    AS "endLine",
      c."pageNumber" AS "pageNumber",
      c."section"    AS "section",
      c."symbol"     AS "symbol",
      d."title"      AS "documentTitle",
      d."sourceType"::text AS "sourceType",
      i."path"       AS "itemPath",
      i."webUrl"     AS "webUrl"
    FROM "document_chunks" c
    JOIN "documents" d ON d."id" = c."documentId"
    LEFT JOIN "data_source_items" i ON i."id" = d."dataSourceItemId"
    WHERE ${where}
    ORDER BY "rank" DESC
    LIMIT ${limit}
  `;
}

/**
 * Stores an embedding for a chunk. Upserts so that re-embedding a chunk
 * (after a model change) replaces the vector rather than duplicating it.
 */
export async function upsertEmbedding(params: {
  chunkId: string;
  embedding: number[];
  model: string;
}): Promise<void> {
  const vector = toVectorLiteral(params.embedding);

  await prisma.$executeRaw`
    INSERT INTO "chunk_embeddings" ("id", "chunkId", "model", "dimensions", "embedding", "createdAt")
    VALUES (
      gen_random_uuid()::text,
      ${params.chunkId},
      ${params.model},
      ${params.embedding.length},
      ${vector}::vector,
      NOW()
    )
    ON CONFLICT ("chunkId") DO UPDATE SET
      "embedding"  = EXCLUDED."embedding",
      "model"      = EXCLUDED."model",
      "dimensions" = EXCLUDED."dimensions"
  `;
}

/** Batch insert, materially faster than one round trip per chunk. */
export async function upsertEmbeddings(
  rows: Array<{ chunkId: string; embedding: number[]; model: string }>,
): Promise<void> {
  if (rows.length === 0) return;

  const values = rows.map(
    (row) =>
      Prisma.sql`(gen_random_uuid()::text, ${row.chunkId}, ${row.model}, ${row.embedding.length}, ${toVectorLiteral(row.embedding)}::vector, NOW())`,
  );

  await prisma.$executeRaw`
    INSERT INTO "chunk_embeddings" ("id", "chunkId", "model", "dimensions", "embedding", "createdAt")
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("chunkId") DO UPDATE SET
      "embedding"  = EXCLUDED."embedding",
      "model"      = EXCLUDED."model",
      "dimensions" = EXCLUDED."dimensions"
  `;
}

/** Counts embedded chunks in a workspace, for the dashboard's real figures. */
export async function countEmbeddedChunks(workspaceId: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*)::bigint AS count
    FROM "chunk_embeddings" e
    JOIN "document_chunks" c ON c."id" = e."chunkId"
    JOIN "documents" d ON d."id" = c."documentId"
    WHERE d."workspaceId" = ${workspaceId}
  `;
  return Number(rows[0]?.count ?? 0);
}
