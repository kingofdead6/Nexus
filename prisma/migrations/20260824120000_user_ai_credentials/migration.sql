-- Per-user AI provider credentials.
--
-- Written by hand rather than generated: `prisma migrate dev` wanted to drop
-- the `embedding` and `content_tsv` columns, because both were created by a
-- previous hand-written migration and have no representation in the Prisma
-- schema (Prisma has no vector or generated-column type). Accepting that
-- would have destroyed every stored embedding and the HNSW index.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "aiTokenEncrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "aiTokenHint" TEXT,
  ADD COLUMN IF NOT EXISTS "aiChatModel" TEXT;
