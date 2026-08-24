# Connectors

## The contract

```ts
interface SourceConnector {
  readonly type: SourceType

  isAvailable(): boolean
  unavailableReason(): string | null

  listItems(options): Promise<ConnectorItem[]>
  fetchContent(externalId, signal): Promise<ConnectorContent>
}
```

A connector fetches and filters. It does not chunk, embed, or index — those
belong to the shared pipeline, so every source gets identical secret detection,
code-aware chunking, and content hashing.

## Adding one

1. Implement the interface under `lib/connectors/<name>/`.
2. Add the type to the `SourceType` enum and migrate.
3. Add OAuth routes if the source needs them.
4. Call `ingestItem` from your sync function.

You do not touch retrieval, chunking, citations, or the chat interface. That
separation is the point of keeping `Document` source-agnostic.

## Availability

A connector without credentials reports as unavailable rather than failing when
used. The UI shows the exact environment variables an operator must set, and
the connect endpoint returns `501 INTEGRATION_NOT_CONFIGURED` naming them.

This is spec §47: a feature either works or is clearly marked unavailable.

## GitHub

**Read-only by construction.** The client exposes no method that writes —
modifying a repository is not something the code can do, not merely something
it chooses not to.

### Flow

```
/api/github/connect      → signed state + nonce cookie → GitHub authorize
/api/github/callback     → exchange code → encrypt token → store
/api/github/repositories → list what the token can read
/api/github/sync         → index the repositories the user selected
```

Nothing is indexed automatically. The user selects repositories explicitly.

### Filtering

Two independent decisions per file:

1. **Walk it at all?** Ignore patterns — `node_modules`, `dist`, `.env`, media,
   archives, binaries, lockfiles. Configurable per source.
2. **Worth indexing?** Priority extensions plus known-important filenames
   (`Dockerfile`, `package.json`, `schema.prisma`, `README`).

Files over 500 KB are skipped: a very large text file is almost always
generated, and indexing it costs many embeddings for little retrieval value.

The pattern matcher supports `*` only. A bare name matches a path segment
(`dist` catches `src/dist/x.js` but not `src/distribution.ts`); a wildcard
matches the basename (`*.png` catches any path ending in `.png`).

### Incremental sync

GitHub blob shas are content-addressed. An unchanged file has the same sha, so
the sync skips it without fetching content or generating an embedding.

## Google Drive

Read-only scope (`drive.readonly`).

### Flow

```
/api/google/connect  → signed state + nonce cookie → Google consent
/api/google/callback → exchange code → encrypt tokens → store
/api/google/files    → browse the hierarchy
/api/google/sync     → index the folders the user selected
```

### Google-native documents

Docs, Sheets, and Slides are not stored as text. They are exported first:

| Type | Exported as |
|---|---|
| Google Docs | Markdown |
| Google Sheets | CSV |
| Google Slides | Plain text |

The exported name gains an extension the extractor recognises, which the
original does not have.

### Token refresh

Drive access tokens last an hour. `getDriveAccessToken` refreshes a minute
before expiry and writes the new token back encrypted, so a long sync does not
die halfway.

Google omits the refresh token on re-grant, so the callback keeps the stored
one rather than nulling a still-valid credential. The authorization URL sets
`prompt=consent` to force a refresh token on first grant.

### Incremental sync

Drive reports `modifiedTime`. An untouched file needs no download and no
embedding.

## OAuth state

Shared by both connectors (`lib/connectors/oauth-state.ts`).

The `state` parameter carries a payload signed with `AUTH_SECRET`, bound to a
single-use nonce in an HTTP-only cookie. On callback both the signature and the
nonce must match, and the nonce is consumed.

This means a forged callback cannot complete a connection into someone else's
account, and a captured callback URL cannot be replayed.

## Disconnecting

Per spec §35, the user chooses what happens to indexed content:

- **Delete indexed knowledge** — removes documents, chunks, and embeddings.
- **Keep indexed snapshot** — content stays searchable but cannot be refreshed.

Credentials are deleted either way. That is not offered as a choice, because
retaining OAuth tokens after a disconnect would be wrong.
