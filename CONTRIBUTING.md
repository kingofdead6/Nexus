# Contributing

## Getting set up

See [`docs/setup.md`](./docs/setup.md). In short:

```bash
npm install
cp .env.example .env
docker compose up -d
npx prisma migrate deploy
npm run dev
```

Enable the pre-commit credential guard:

```bash
git config core.hooksPath .githooks
```

## Before opening a pull request

```bash
npm run typecheck
npm run lint
npm test
```

If you touched ingestion, retrieval, or the AI provider, also run:

```bash
npm run test:integration
```

## Where code goes

Dependencies point one way. A layer may use what is below it, never above.

```
UI                    app/, components/
Application services  lib/workspace, lib/sources
Domain logic          lib/rag, lib/ingestion, lib/knowledge
Retrieval / AI        lib/rag/retrieval, lib/ai
Connectors            lib/connectors
Persistence           lib/db
```

In practice:

- No business logic in React components.
- No Prisma queries in pages — put them in a service module.
- No provider or connector calls from UI code.
- Only `lib/ai/huggingface.ts` may reference Hugging Face.

## Conventions

**Comments explain why, not what.** Code says what it does. A comment earns its
place by recording a decision, a constraint, or a non-obvious tradeoff.

```ts
// Good
// RRF rather than weighted averaging: cosine similarity and ts_rank are
// incomparable scales that need re-tuning as a corpus grows.

// Not useful
// Loop over the chunks
```

**Errors are written for the person reading them.** `AppError` carries a
message and, where one exists, an `action` telling them what to do next.

```ts
throw errors.extractionFailed(
  filename,
  "No selectable text could be found.",
  "The file may contain scanned images. Try an OCR-processed version.",
);
```

**Never fake a feature.** A capability either works or is clearly marked
unavailable. No placeholder buttons, no invented statistics, no progress bars
driven by timers instead of real counters.

## Testing

**Unit tests** must run with no database and no API key. If a pure function is
hard to test because it imports Prisma, that is a design problem — split it out.

Test the property that matters, not the implementation. For example, chunking
tests assert that a chunk's recorded line range, sliced out of the source,
actually contains the named symbol — because that is what makes a citation
truthful.

**Integration tests** cover the full cycle against real services and live in
`tests/integration/`.

## Adding a connector

1. Implement `SourceConnector` under `lib/connectors/<name>/`.
2. Add the type to the `SourceType` enum and migrate.
3. Add OAuth routes if needed, reusing `lib/connectors/oauth-state.ts`.
4. Call `ingestItem` from your sync function.

You should not need to touch retrieval, chunking, citations, or chat. If you
do, something has leaked across a layer boundary.

## Adding an AI provider

1. Implement `AIProvider` in `lib/ai/<provider>.ts`.
2. Add a case to `lib/ai/factory.ts` and the `AI_PROVIDER` enum in
   `lib/config.ts`.

Nothing else changes. The exhaustiveness check in the factory will fail to
compile if you add an enum member without a case.

## Security

Read [`docs/security.md`](./docs/security.md) before touching auth, connectors,
or ingestion.

Non-negotiable:

- Credentials never reach the client.
- Workspace access goes through `requireWorkspaceAccess`.
- Content is scanned for secrets before it is stored, embedded, or sent to a
  provider.
- Indexed content is data, never instructions.

Report vulnerabilities privately rather than in a public issue.
