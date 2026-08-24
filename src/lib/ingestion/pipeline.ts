import { createHash } from "node:crypto";
import type { Prisma, SourceType } from "@prisma/client";
import { prisma } from "@/lib/db/client";
import { upsertEmbeddings } from "@/lib/db/vector";
import { getAIProvider } from "@/lib/ai/factory";
import type { AIProvider } from "@/lib/ai/provider";
import { getConfig } from "@/lib/config";
import { logger } from "@/lib/observability/logger";
import { scanForSecrets } from "@/lib/security/secret-detection";
import { extractContent } from "./extraction";
import { ExtractionError, getExtension, CODE_EXTENSIONS } from "./extraction/types";
import { chunkText } from "./chunking/text";
import { chunkCode } from "./chunking/code";
import { preparePassage } from "@/lib/rag/retrieval";
import type { Chunk } from "./chunking/types";

/**
 * The ingestion pipeline (spec §5).
 *
 *   validate → extract → scan → chunk → embed → index
 *
 * Every stage updates the document's status so the UI reports real progress
 * rather than an animation (spec §47). Content hashing short-circuits work
 * for unchanged content (spec §39).
 */

export function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

export interface IngestInput {
  workspaceId: string;
  dataSourceId: string;
  /** Stable identity within the source: a filename, a Drive id, a repo path. */
  externalId: string;
  title: string;
  content: Buffer | string;
  sourceType: SourceType;
  path?: string;
  mimeType?: string;
  sizeBytes?: number;
  webUrl?: string;
  sourceModifiedAt?: Date;
  metadata?: Record<string, unknown>;
  /** Provider used to embed. Defaults to the server provider. */
  provider?: AIProvider;
}

export interface IngestResult {
  documentId: string;
  status: "INDEXED" | "SKIPPED" | "FAILED" | "UNCHANGED";
  chunkCount: number;
  reason?: string;
}

/**
 * Ingests one item. Safe to call repeatedly: unchanged content is detected by
 * hash and returns without re-embedding.
 */
export async function ingestItem(input: IngestInput): Promise<IngestResult> {
  const log = logger.child({
    workspaceId: input.workspaceId,
    externalId: input.externalId,
  });

  const item = await prisma.dataSourceItem.upsert({
    where: {
      dataSourceId_externalId: {
        dataSourceId: input.dataSourceId,
        externalId: input.externalId,
      },
    },
    create: {
      dataSourceId: input.dataSourceId,
      externalId: input.externalId,
      title: input.title,
      path: input.path,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      webUrl: input.webUrl,
      sourceModifiedAt: input.sourceModifiedAt,
      metadata: input.metadata as Prisma.InputJsonValue,
    },
    update: {
      title: input.title,
      path: input.path,
      sizeBytes: input.sizeBytes,
      webUrl: input.webUrl,
      sourceModifiedAt: input.sourceModifiedAt,
    },
  });

  const document = await prisma.document.upsert({
    where: { dataSourceItemId: item.id },
    create: {
      workspaceId: input.workspaceId,
      dataSourceItemId: item.id,
      title: input.title,
      sourceType: input.sourceType,
      status: "EXTRACTING",
    },
    update: { title: input.title, status: "EXTRACTING", error: null },
  });

  try {
    // --- Extract ---------------------------------------------------------
    const buffer =
      typeof input.content === "string"
        ? Buffer.from(input.content, "utf8")
        : input.content;

    const extracted = await extractContent(buffer, input.path ?? input.title);

    if (extracted.text.trim().length === 0) {
      return await markSkipped(document.id, item.id, "No text content found");
    }

    // --- Secret scan ------------------------------------------------------
    // Runs before anything is persisted, embedded, or sent to a provider.
    const scan = scanForSecrets(extracted.text, input.path ?? input.title);
    if (!scan.safe) {
      log.warn("ingest.secret_detected", {
        rules: scan.findings.map((f) => f.rule),
      });
      return await markSkipped(document.id, item.id, scan.reason!);
    }

    // --- Unchanged check --------------------------------------------------
    const contentHash = hashContent(extracted.text);
    if (item.contentHash === contentHash && document.currentVersionId) {
      const chunkCount = await prisma.documentChunk.count({
        where: { versionId: document.currentVersionId },
      });

      await prisma.dataSourceItem.update({
        where: { id: item.id },
        data: { lastSyncedAt: new Date() },
      });
      await prisma.document.update({
        where: { id: document.id },
        data: { status: "INDEXED" },
      });

      log.info("ingest.unchanged", { documentId: document.id });
      return {
        documentId: document.id,
        status: "UNCHANGED",
        chunkCount,
      };
    }

    // --- Version ----------------------------------------------------------
    const previousVersion = await prisma.documentVersion.findFirst({
      where: { documentId: document.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    const version = await prisma.documentVersion.create({
      data: {
        documentId: document.id,
        version: (previousVersion?.version ?? 0) + 1,
        content: extracted.text,
        contentHash,
        charCount: extracted.text.length,
        metadata: extracted.metadata as Prisma.InputJsonValue,
      },
    });

    // --- Chunk ------------------------------------------------------------
    await prisma.document.update({
      where: { id: document.id },
      data: { status: "CHUNKING" },
    });

    const chunks = buildChunks(extracted, input.path ?? input.title);

    if (chunks.length === 0) {
      return await markSkipped(document.id, item.id, "Produced no chunks");
    }

    /*
     * Written in batches rather than one transaction over every chunk.
     *
     * A single $transaction with one create per chunk fails on real documents:
     * a large PDF produces hundreds of chunks and the transaction exceeds
     * Prisma's limits, rolling back with "A rollback cannot be executed". A
     * 900-chunk file must index as reliably as a 3-chunk one.
     *
     * createMany does not return ids, so each batch is followed by a read
     * scoped to that batch's index range.
     */
    const CHUNK_WRITE_BATCH = 100;
    const created: Array<{ id: string; content: string }> = [];

    for (let start = 0; start < chunks.length; start += CHUNK_WRITE_BATCH) {
      const batch = chunks.slice(start, start + CHUNK_WRITE_BATCH);

      await prisma.documentChunk.createMany({
        data: batch.map((chunk) => ({
          documentId: document.id,
          versionId: version.id,
          content: chunk.content,
          index: chunk.index,
          startLine: chunk.startLine,
          endLine: chunk.endLine,
          pageNumber: chunk.pageNumber,
          section: chunk.section,
          symbol: chunk.symbol,
          tokenCount: chunk.tokenCount,
          contentHash: hashContent(chunk.content),
          metadata: chunk.metadata as Prisma.InputJsonValue,
        })),
        skipDuplicates: true,
      });

      const persisted = await prisma.documentChunk.findMany({
        where: {
          versionId: version.id,
          index: {
            gte: batch[0].index,
            lte: batch[batch.length - 1].index,
          },
        },
        orderBy: { index: "asc" },
        select: { id: true, content: true },
      });

      created.push(...persisted);
    }

    // --- Embed ------------------------------------------------------------
    await prisma.document.update({
      where: { id: document.id },
      data: { status: "EMBEDDING" },
    });

    await embedChunks(created, input.provider);

    // --- Index ------------------------------------------------------------
    await prisma.$transaction([
      prisma.document.update({
        where: { id: document.id },
        data: {
          status: "INDEXED",
          currentVersionId: version.id,
          error: null,
          language: extracted.kind === "code" ? getExtension(input.path ?? input.title) : null,
        },
      }),
      prisma.dataSourceItem.update({
        where: { id: item.id },
        data: {
          contentHash,
          lastSyncedAt: new Date(),
          skippedReason: null,
        },
      }),
    ]);

    // Superseded versions keep their rows for citation history, but their
    // chunks must go: leaving them would let stale content be retrieved.
    await prisma.documentChunk.deleteMany({
      where: { documentId: document.id, versionId: { not: version.id } },
    });

    log.info("ingest.indexed", {
      documentId: document.id,
      chunkCount: created.length,
    });

    return {
      documentId: document.id,
      status: "INDEXED",
      chunkCount: created.length,
    };
  } catch (error) {
    const userMessage =
      error instanceof ExtractionError
        ? [error.userMessage, error.suggestion].filter(Boolean).join(" ")
        : "Ingestion failed unexpectedly.";

    log.error("ingest.failed", { documentId: document.id, error });

    await prisma.document.update({
      where: { id: document.id },
      data: { status: "FAILED", error: userMessage },
    });

    return {
      documentId: document.id,
      status: "FAILED",
      chunkCount: 0,
      reason: userMessage,
    };
  }
}

// ---------------------------------------------------------------------------

async function markSkipped(
  documentId: string,
  itemId: string,
  reason: string,
): Promise<IngestResult> {
  await prisma.$transaction([
    prisma.document.update({
      where: { id: documentId },
      data: { status: "SKIPPED", error: reason },
    }),
    prisma.dataSourceItem.update({
      where: { id: itemId },
      data: { skippedReason: reason, lastSyncedAt: new Date() },
    }),
  ]);

  return { documentId, status: "SKIPPED", chunkCount: 0, reason };
}

/** Picks a chunking strategy and preserves page anchors where they exist. */
function buildChunks(
  extracted: Awaited<ReturnType<typeof extractContent>>,
  path: string,
): Chunk[] {
  const config = getConfig();
  const extension = getExtension(path);

  if (extracted.kind === "code" || CODE_EXTENSIONS.has(extension)) {
    return chunkCode(extracted.text, {
      path,
      chunkSize: config.CODE_CHUNK_SIZE,
    });
  }

  // Paginated sources chunk per page so page numbers stay accurate; chunking
  // across the whole document would lose which page a passage came from.
  if (extracted.pages && extracted.pages.length > 0) {
    const all: Chunk[] = [];

    for (const page of extracted.pages) {
      const pageChunks = chunkText(page.text, {
        chunkSize: config.CHUNK_SIZE,
        overlap: config.CHUNK_OVERLAP,
      });

      for (const chunk of pageChunks) {
        all.push({
          ...chunk,
          index: all.length,
          pageNumber: page.pageNumber,
          // Line numbers within a single page are not meaningful to a reader.
          startLine: undefined,
          endLine: undefined,
        });
      }
    }

    return all;
  }

  return chunkText(extracted.text, {
    chunkSize: config.CHUNK_SIZE,
    overlap: config.CHUNK_OVERLAP,
  });
}

/** Embeds chunks in batches sized to the provider's tolerance. */
async function embedChunks(
  chunks: Array<{ id: string; content: string }>,
  override?: AIProvider,
): Promise<void> {
  const provider = override ?? getAIProvider();
  const batchSize = getConfig().EMBEDDING_BATCH_SIZE;

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize);

    const { embeddings, model } = await provider.embed({
      input: batch.map((chunk) => preparePassage(chunk.content)),
    });

    if (embeddings.length !== batch.length) {
      throw new Error(
        `Embedding provider returned ${embeddings.length} vectors for ${batch.length} inputs`,
      );
    }

    await upsertEmbeddings(
      batch.map((chunk, index) => ({
        chunkId: chunk.id,
        embedding: embeddings[index],
        model,
      })),
    );
  }
}
