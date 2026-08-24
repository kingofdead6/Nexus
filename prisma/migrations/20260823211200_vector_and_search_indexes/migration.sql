-- Vector storage and hybrid-search indexes.
--
-- Prisma has no native `vector` type, so the embedding column is added here.
-- The dimension MUST match HF_EMBEDDING_DIMENSIONS. Verified against the live
-- provider: intfloat/multilingual-e5-large returns 1024 dimensions.
--
-- Changing the embedding model to one with a different dimension requires a
-- new migration altering this column, and re-embedding every chunk.

ALTER TABLE "chunk_embeddings"
  ADD COLUMN IF NOT EXISTS "embedding" vector(1024);

-- HNSW beats IVFFlat here: it needs no training step (so it works on an empty
-- table, which matters for a fresh install) and gives better recall at the
-- small-to-medium corpus sizes a personal knowledge base has.
--
-- Cosine distance, because the embedding models are trained for cosine
-- similarity and we do not L2-normalise before storing.
CREATE INDEX IF NOT EXISTS "chunk_embeddings_embedding_hnsw_idx"
  ON "chunk_embeddings"
  USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Keyword half of hybrid search (spec §12).
-- A generated tsvector column keeps the index in sync automatically rather
-- than relying on a trigger that could drift.
ALTER TABLE "document_chunks"
  ADD COLUMN IF NOT EXISTS "content_tsv" tsvector
  GENERATED ALWAYS AS (to_tsvector('english', "content")) STORED;

CREATE INDEX IF NOT EXISTS "document_chunks_content_tsv_idx"
  ON "document_chunks"
  USING GIN ("content_tsv");

-- Trigram index for filename/path search in the Knowledge explorer, which
-- needs to match substrings that full-text search tokenises away
-- (for example "auth.service" inside "src/services/auth.service.ts").
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

CREATE INDEX IF NOT EXISTS "documents_title_trgm_idx"
  ON "documents"
  USING GIN ("title" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "data_source_items_path_trgm_idx"
  ON "data_source_items"
  USING GIN ("path" gin_trgm_ops);

-- Retrieval always filters by workspace before ranking (spec §23 isolation),
-- so the join path from chunk to workspace must be indexed.
CREATE INDEX IF NOT EXISTS "document_chunks_document_id_idx"
  ON "document_chunks" ("documentId");
