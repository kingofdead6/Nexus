import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { retrieveKnowledge } from "@/lib/rag/retrieval";
import { formatLocation } from "@/lib/rag/citations";

/**
 * Global search (spec §30).
 *
 * Uses the same retrieval service as the RAG pipeline, without the LLM —
 * which is exactly why retrieval was built independent of it (spec §12).
 */
const querySchema = z.object({
  workspaceId: z.string().min(1),
  q: z.string().trim().min(1).max(500),
  limit: z.coerce.number().int().min(1).max(50).default(15),
});

export const GET = handler(async (request: Request) => {
  const url = new URL(request.url);
  const params = querySchema.parse(Object.fromEntries(url.searchParams));
  const access = await requireWorkspaceAccess(params.workspaceId);

  const chunks = await retrieveKnowledge({
    workspaceId: access.workspaceId,
    query: params.q,
    limit: params.limit,
  });

  return ok({
    results: chunks.map((chunk) => ({
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      sourceType: chunk.sourceType,
      location: formatLocation(chunk),
      score: chunk.score,
      // A short preview, enough to judge relevance without loading the doc.
      preview:
        chunk.content.length > 220
          ? `${chunk.content.slice(0, 220).trimEnd()}…`
          : chunk.content,
    })),
  });
});
