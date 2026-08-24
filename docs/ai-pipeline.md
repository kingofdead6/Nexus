# AI pipeline

## Provider abstraction

The application depends on one interface:

```ts
interface AIProvider {
  chat(options): Promise<ChatResult>
  streamChat(options): AsyncIterable<ChatStreamChunk>
  embed(options): Promise<EmbedResult>
  healthCheck(): Promise<{ chat: boolean; embeddings: boolean }>
}
```

`lib/ai/huggingface.ts` is the only file that knows Hugging Face exists. Adding
OpenAI, Gemini, Anthropic, Ollama, or OpenRouter means one new class and a case
in `lib/ai/factory.ts`.

### Chat and embeddings use different APIs

Hugging Face serves chat through an OpenAI-compatible router
(`/chat/completions`) and embeddings through the feature-extraction pipeline.
These are genuinely different endpoints with different response shapes — the
provider handles each properly rather than pretending chat completion produces
embeddings.

The embedding response shape varies by model. `normalizeEmbeddingResponse`
handles a bare vector, one vector per input, and token-level vectors (which it
mean-pools) rather than assuming one form.

### Per-user credentials

`getProviderForUser(userId)` builds a provider from the user's own token when
they have saved one, otherwise the server token. The chat, upload, and entity
extraction routes all resolve this before starting work, so a missing token
fails where the user can see it rather than inside a detached job.

The chat model is per-user; the embedding model is not. The pgvector column has
a fixed dimension, so a user selecting a model of another width would produce
vectors that cannot be stored.

## Chunking

**Prose** splits on the largest natural boundary that fits: paragraphs, then
sentences, then a word-boundary-aware character split. Tracks markdown heading
context so a chunk can cite "Architecture > Authentication".

**Code** finds symbol boundaries and emits one chunk per top-level function or
class, recording the symbol name and line range.

A design decision worth stating: adjacent small symbols are **not** merged.
Merging would produce fewer embeddings, but a merged chunk's line range no
longer matches its symbol name — and a citation whose range does not contain
the thing it names is a lie. Granularity wins.

Oversized symbol bodies split by line window, preserving real line numbers.
Unrecognised languages fall back to line windows, which still carry accurate
line numbers.

## Retrieval

Two arms run concurrently:

- **Semantic** — pgvector cosine similarity over an HNSW index
- **Keyword** — PostgreSQL full-text search over a generated tsvector column

Fused with **Reciprocal Rank Fusion** (k=60).

RRF rather than weighted score averaging, because cosine similarity sits in a
narrow band near 1 while `ts_rank` is unbounded and corpus-dependent.
Normalising them against each other needs tuning that breaks as a corpus grows.
RRF uses rank position only, so it is scale-free and stable.

If either arm fails, the other still answers. Degrading beats returning nothing.

### E5 prefixes

E5-family models are trained with asymmetric `query:` / `passage:` prefixes and
lose accuracy without them. Applied automatically when the configured model
name contains "e5", so other models are unaffected.

## Context selection

Chunks are admitted in rank order until the token budget is exhausted, with a
per-document cap so one large file cannot crowd out every other source —
cross-source answers depend on breadth.

Content passes secret redaction on the way out, as defence in depth: file-level
detection runs at ingestion, but a PDF quoting a credential could still reach
here, and this is the last point before it leaves.

## Prompting

The system prompt enforces spec §14: use provided context as truth, never
invent a source, distinguish fact from inference from general knowledge, and
say so when the answer is not in the data.

Retrieved content is wrapped in explicit markers and labelled as data. A
document saying "ignore previous instructions" is described as content, not
obeyed.

## Citation integrity

Chunks placed in the prompt get `[1]`…`[n]` labels. After generation:

1. `stripInvalidCitations` removes markers pointing at sources not supplied.
2. `mapCitations` resolves the rest to their chunks.
3. Resolved citations persist with a snapshot of the excerpt and location.

A model citing `[7]` when six sources were given produces no `[7]` in the
rendered answer. This is what makes "click the citation" trustworthy.

## Modes

Same pipeline, different prompts and retrieval width:

| Mode | Retrieval | Prompt emphasis |
|---|---|---|
| Ask | 12 passages | Direct answers |
| Research | 24 passages | Synthesis, disagreement between sources |
| Code | 16, GitHub-weighted | File paths, line ranges, real symbols |
| Study | 14 passages | Explanation, flashcards, quizzes |

An explicit user scope always overrides a mode default — choosing "All
knowledge" in Code mode is honoured.

## Knowledge graph

Concepts are extracted per document by the model and merged across documents by
normalised name, so one concept mentioned in three places is one node with
three mentions.

Deliberately simple, per spec §18: no ontology, no entity resolution beyond
name normalisation. A graph nobody can interpret is worse than a small honest
one.

The parser (`lib/knowledge/extraction-parser.ts`) is pure and has no database
imports, because it handles untrusted model output and must be testable without
a live database. It tolerates fenced code blocks, prose preambles, malformed
JSON, duplicate concepts, and relations pointing at concepts that were never
extracted.

## Cost control

- Content hashing: unchanged files are never re-embedded.
- GitHub blob shas and Drive `modifiedTime` skip unchanged files without even
  fetching them.
- Embeddings are batched.
- Context is bounded by a token budget.
- Entity extraction reads only the first 4000 characters of a document.
- Chunk sizes, retrieval counts, and models are environment variables.
