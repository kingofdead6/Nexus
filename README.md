# Nexus

An AI knowledge OS. Connect your documents, code, and drive; ask questions
across all of it; get answers that cite the exact file, page, and line they
came from.

Self-hosted — your content stays on infrastructure you control.

---

## What it does

- **Ingests** PDFs, DOCX, Markdown, CSV, JSON, and source code, plus GitHub
  repositories and Google Drive folders you select.
- **Indexes** them into chunks with citation anchors: line ranges and symbol
  names for code, page numbers for PDFs, heading paths for prose.
- **Retrieves** with hybrid search — pgvector semantic search fused with
  PostgreSQL full-text search by Reciprocal Rank Fusion.
- **Answers** questions with streamed responses and inline citations you can
  click to read the original.

### Things it deliberately does not do

- Never writes to your repositories. The GitHub client has no write method.
- Never sends your whole knowledge base to a model — only passages retrieved
  for the current question, within a token budget.
- Never indexes a file that looks like it contains credentials.
- Never indexes anything automatically. You pick each repository and folder.

---

## Requirements

- Node.js 20+
- PostgreSQL 14+ with the `vector` extension
- A Hugging Face token with Inference Providers access

---

## Setup

```bash
npm install
cp .env.example .env
```

### 1. Database

Locally, with Docker:

```bash
docker compose up -d
# DATABASE_URL=postgresql://nexus:nexus@localhost:5432/nexus
```

Or use managed Postgres — Neon and Supabase both support pgvector.

### 2. Secrets

```bash
# Session signing key
npx auth secret

# Token encryption key (32 bytes) for OAuth credentials at rest
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Put both in `.env` as `AUTH_SECRET` and `ENCRYPTION_KEY`.

### 3. AI provider

Each user can supply their own Hugging Face token in **Settings → AI provider**,
so inference is billed to their account. The server token below is the fallback
for anyone who has not.

```env
HF_TOKEN=your_token
HF_CHAT_MODEL=meta-llama/Llama-3.3-70B-Instruct
HF_EMBEDDING_MODEL=intfloat/multilingual-e5-large
HF_EMBEDDING_DIMENSIONS=1024
```

> **`HF_EMBEDDING_DIMENSIONS` must match your embedding model's real output
> size.** The pgvector column is created at that width. Changing the model to
> one with different dimensions requires a migration and re-embedding
> everything. Verify the true dimension rather than trusting the model card.

### 4. Migrate and run

```bash
npx prisma migrate deploy
npm run dev
```

Open `http://localhost:3000`, create an account, and upload a document. A
workspace is created for you.

---

## Optional connectors

Nexus runs without these. Each shows as unavailable in the interface — with
the exact variables to set — rather than failing when clicked.

### GitHub

Register a GitHub App at `https://github.com/settings/apps/new`:

- **Permissions** (read-only): Repository → Contents: Read, Metadata: Read
- **Callback URL**: `http://localhost:3000/api/github/callback`

```env
GITHUB_APP_ID=
GITHUB_APP_CLIENT_ID=
GITHUB_APP_CLIENT_SECRET=
GITHUB_PRIVATE_KEY=
```

### Google Drive

In Google Cloud Console: enable the Drive API, then create an OAuth client for
a web application.

- **Scope**: `https://www.googleapis.com/auth/drive.readonly`
- **Redirect URI**: `http://localhost:3000/api/google/callback`

```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
```

---

## Architecture

Layered, with dependencies pointing one way only:

```
UI (app/, components/)
  ↓
Application services (lib/workspace, lib/sources)
  ↓
Domain logic (lib/rag, lib/ingestion)
  ↓
Retrieval / AI (lib/rag/retrieval, lib/ai)
  ↓
Connectors (lib/connectors)
  ↓
Persistence (lib/db)
```

Consequences worth knowing:

- **The RAG pipeline never learns where content came from.** Everything below
  `Document` is source-agnostic, so adding a connector does not touch
  retrieval.
- **Only `lib/ai/huggingface.ts` knows Hugging Face exists.** Adding OpenAI or
  Ollama means one new class implementing `AIProvider`.
- **Retrieval is independent of the LLM**, which is why global search and the
  command palette reuse it directly.

```
src/
├── app/
│   ├── (marketing)/     public site
│   ├── (auth)/          sign in and sign up
│   ├── (app)/           the product, behind auth
│   └── api/             route handlers
├── components/
├── lib/
│   ├── ai/              provider interface + Hugging Face
│   ├── auth/            session and authorization
│   ├── connectors/      github, google-drive
│   ├── db/              Prisma client, pgvector queries
│   ├── ingestion/       extraction, chunking, jobs, pipeline
│   ├── knowledge/       entity extraction
│   ├── rag/             retrieval, context, citations, pipeline
│   └── security/        crypto, secret detection, rate limiting
├── prisma/
└── tests/
```

Further detail in [`docs/`](./docs): architecture, AI pipeline, connectors,
security, and setup.

---

## Commands

```bash
npm run dev               # development server
npm run build             # production build
npm start                 # serve the build

npm test                  # unit tests (no credentials needed)
npm run test:integration  # full pipeline against real DB + AI provider
npm run typecheck         # tsc --noEmit
npm run lint

npm run db:migrate        # create and apply a migration
npm run db:deploy         # apply migrations (production)
npm run db:studio         # browse the database
```

---

## Testing

Unit tests cover chunking, secret detection, citation mapping, log redaction,
repository filters, and entity parsing. They need no database or API key.

Integration tests exercise the full cycle — upload, ingest, retrieve, answer —
against a real database and AI provider, and assert the properties that matter:
citations resolve to real sources, credentials never reach an answer, unchanged
content is not re-embedded, and the model declines rather than fabricating when
nothing relevant is indexed.

---

## Security

- OAuth tokens and per-user AI tokens are encrypted at rest (AES-256-GCM) and
  never reach the browser — settings shows a masked hint only.
- Passwords are hashed with bcrypt. Failed logins do not reveal whether an
  email is registered, in the message or the timing.
- Workspace isolation is enforced in SQL, not application code.
- Files are scanned for credentials before anything is stored, embedded, or
  sent to a model.
- Retrieved content passes a redaction step before leaving for the provider.
- Indexed content is treated as data, never instructions — a document
  containing "ignore previous instructions" is described, not obeyed.

A pre-commit hook (`.githooks/pre-commit`) blocks credentials from being
committed. It is enabled by `git config core.hooksPath .githooks`.

See [`docs/security.md`](./docs/security.md).

---

## Deployment

Nexus is a standard Next.js application.

```bash
npm run build
npm start
```

Requirements in production:

- `DATABASE_URL` pointing at Postgres with pgvector
- `AUTH_SECRET`, `AUTH_URL`, `ENCRYPTION_KEY`
- `HF_TOKEN` and model configuration
- Run `npx prisma migrate deploy` on release

Note that ingestion jobs run in-process. On a platform that suspends idle
instances, a long sync may be interrupted; interrupted jobs are marked failed
rather than left running forever, and can be retried.

---

## Known limitations

Stated plainly rather than discovered later:

- **Jobs are in-process.** Fine for a single-node self-hosted install. Multiple
  instances each run their own jobs; the interface is shaped so Redis/BullMQ
  can replace it without changing callers.
- **Rate limiting is per-instance**, held in memory.
- **Scanned PDFs are not OCR'd.** They are reported as containing no
  selectable text, with a suggestion, rather than silently indexing nothing.
- **The knowledge graph is a first version.** Concepts come from model
  extraction with name normalisation, not a real ontology or entity resolution.
- **Reranking is not implemented.** Retrieval is hybrid search with RRF; a
  cross-encoder reranker would improve precision and is the natural next step.
