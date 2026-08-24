# Architecture

## Layers

Dependencies point one way. A layer may use what is below it, never above.

```
UI                    app/, components/
Application services  lib/workspace, lib/sources
Domain logic          lib/rag, lib/ingestion, lib/knowledge
Retrieval / AI        lib/rag/retrieval, lib/ai
Connectors            lib/connectors
Persistence           lib/db
```

Rules this enforces, from spec §40:

- No business logic in React components.
- No GitHub or Hugging Face calls from UI code.
- No Prisma queries scattered through pages — service modules own them.

## The central design decision

**Source metadata is separated from normalized searchable knowledge.**

```
GitHub file    ─┐
Drive file     ─┼─→ DataSourceItem → Document → DocumentVersion → DocumentChunk → ChunkEmbedding
Uploaded file  ─┘
```

Everything from `Document` down is source-agnostic. The RAG pipeline never
learns whether a chunk came from GitHub, Drive, or an upload — it only sees
chunks with citation anchors.

The payoff: adding a connector means implementing `SourceConnector` and calling
`ingestItem`. Retrieval, chunking, secret detection, citations, and the chat
interface are untouched.

## Data model

| Entity | Purpose |
|---|---|
| `Workspace` | Isolation boundary for all knowledge |
| `ConnectedAccount` | OAuth credentials, encrypted at rest |
| `DataSource` | A connected place: a repo, a folder, uploads |
| `DataSourceItem` | One addressable thing, with sync bookkeeping |
| `Document` | Normalized content, source-agnostic |
| `DocumentVersion` | A point-in-time snapshot with a content hash |
| `DocumentChunk` | A retrievable passage with citation anchors |
| `ChunkEmbedding` | The vector, separate so re-embedding does not rewrite chunks |
| `Citation` | Resolved at answer time, snapshotted so history survives re-sync |
| `Job` | Background work with real progress counters |

### Why some things are separate

**`ChunkEmbedding` apart from `DocumentChunk`** — changing embedding model means
re-running vectors without touching chunk rows, and a chunk can exist before it
is embedded.

**`DocumentVersion` apart from `Document`** — re-syncing unchanged content must
not create a version. The `contentHash` guard is what makes repeated syncs
nearly free.

**`Citation` snapshots its source** — an answer from last month still renders
correctly after the underlying document changed or was deleted.

## Request flow: asking a question

```
POST /api/chat
  → auth: requireWorkspaceAccess
  → rate limit
  → persist the user message
  → runRagPipeline
      → embed the question
      → hybrid search (pgvector + full-text, fused by RRF)
      → select context within a token budget
      → build the prompt with a data/instruction boundary
      → stream from the AI provider
  → strip citations the model invented
  → persist the answer with citation snapshots
  → SSE: conversation → sources → delta… → done
```

Sources are emitted before the first token, so the interface shows what an
answer will be based on while it is still generating.

## Request flow: ingesting a file

```
POST /api/upload
  → validate type and size (rejections reported immediately)
  → create placeholder documents so the client can poll
  → return; processing continues detached
      → extract text
      → scan for secrets      ← before anything is stored or embedded
      → compare content hash  ← unchanged content stops here
      → create a version
      → chunk (code-aware or prose)
      → write chunks in batches of 100
      → embed in batches
      → mark indexed, retire superseded chunks
```

Each stage writes the document status, which is what the progress UI reads —
the bar tracks real work rather than a timer.

## Jobs

Database-backed, running in-process, detached from the request that created
them. Progress is written as real counters.

Deliberately not Redis/BullMQ yet: for a single-node self-hosted install that
would be infrastructure to run for no benefit. The interface — create, start,
report progress, complete, fail — is what a queue would expose, so replacing
the backend later does not change callers.

Jobs left `RUNNING` by a server restart are reconciled to `FAILED` rather than
spinning forever in the UI.
