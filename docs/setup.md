# Setup

## Prerequisites

- Node.js 20 or newer
- PostgreSQL 14+ with the `vector` extension available
- A Hugging Face token with Inference Providers access

## Quick start

```bash
npm install
cp .env.example .env
docker compose up -d          # local Postgres with pgvector
npx prisma migrate deploy
npm run dev
```

Then fill in the secrets below, restart, and open `http://localhost:3000`.

## Environment

### Required

```env
DATABASE_URL=postgresql://nexus:nexus@localhost:5432/nexus
AUTH_SECRET=          # npx auth secret
AUTH_URL=http://localhost:3000
ENCRYPTION_KEY=       # node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
HF_TOKEN=
```

### Models

```env
HF_BASE_URL=https://router.huggingface.co/v1
HF_CHAT_MODEL=meta-llama/Llama-3.3-70B-Instruct
HF_EMBEDDING_MODEL=intfloat/multilingual-e5-large
HF_EMBEDDING_DIMENSIONS=1024
```

**`HF_EMBEDDING_DIMENSIONS` must match the model's real output size.** The
pgvector column is created at that width.

Common values:

| Model | Dimensions |
|---|---|
| `intfloat/multilingual-e5-large` | 1024 |
| `BAAI/bge-base-en-v1.5` | 768 |
| `sentence-transformers/all-MiniLM-L6-v2` | 384 |

Verify rather than trusting a model card:

```bash
curl -s -X POST \
  "https://router.huggingface.co/hf-inference/models/$MODEL/pipeline/feature-extraction" \
  -H "Authorization: Bearer $HF_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"inputs":["test"]}' | head -c 200
```

Changing to a model with different dimensions requires a migration altering the
column and re-embedding everything.

### Tuning

```env
CHUNK_SIZE=1200
CHUNK_OVERLAP=200
CODE_CHUNK_SIZE=1600
EMBEDDING_BATCH_SIZE=16
MAX_UPLOAD_BYTES=26214400

RETRIEVAL_LIMIT=12
RETRIEVAL_CANDIDATES=60
CONTEXT_TOKEN_BUDGET=6000

RATE_LIMIT_CHAT_PER_MINUTE=20
RATE_LIMIT_INGEST_PER_MINUTE=60
```

## Database

### Docker (recommended locally)

```bash
docker compose up -d
docker compose logs -f postgres   # wait for "ready to accept connections"
```

### Managed Postgres

Neon and Supabase both support pgvector. If your user cannot create
extensions, run this once as an admin:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Migrations

```bash
npx prisma migrate deploy   # apply (production)
npm run db:migrate          # create and apply (development)
npm run db:studio           # browse
```

## Verifying the install

```bash
npm run typecheck
npm test                    # no credentials needed
npm run test:integration    # needs DATABASE_URL and HF_TOKEN
```

The integration suite exercises upload → ingest → retrieve → answer against
real services. If it passes, the whole pipeline works.

## Troubleshooting

**`Cannot find module 'pdf.worker.mjs'` on PDF upload**
pdfjs loads its worker by path at runtime. `next.config.ts` marks `pdf-parse`
and `mammoth` as `serverExternalPackages` so they resolve from `node_modules`.
If you removed that, put it back.

**Migration fails with an extension error**
Your database user cannot create extensions. Run
`CREATE EXTENSION vector;` as an admin, then re-run the migration.

**Embeddings fail with a dimension mismatch**
`HF_EMBEDDING_DIMENSIONS` does not match the model. Correct it, then
re-index — existing vectors are the wrong width.

**A file was skipped for security**
Secret detection matched credential material. This is intended. Remove the
credential, or exclude the file via the source's ignore patterns.

**Questions return "no AI provider configured"**
`HF_TOKEN` is unset. Uploads still work; answering does not.

**A sync says "Interrupted — the server restarted"**
Jobs run in-process. A restart mid-sync marks them failed rather than leaving
them running forever. Re-run the sync; unchanged files are skipped, so it
resumes cheaply.

## Production

```bash
npm run build
npm start
```

- Set `AUTH_URL` to the public origin.
- Run `npx prisma migrate deploy` on release.
- Update OAuth callback URLs to the production domain.
- Never commit `.env`.
