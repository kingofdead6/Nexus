"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

/**
 * Knowledge graph (spec §18).
 *
 * A force-directed layout computed on a canvas rather than pulling in a graph
 * library — the simulation is ~40 lines and avoids a heavy dependency for one
 * screen. Clicking a node shows where the concept is mentioned and what it
 * relates to.
 */

interface Entity {
  id: string;
  name: string;
  type: string;
  mentionCount: number;
  mentions: Array<{
    document: { id: string; title: string; sourceType: string };
  }>;
}

interface Relation {
  id: string;
  sourceId: string;
  targetId: string;
  type: string;
}

interface Node extends Entity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export function GraphView({
  workspaceId,
  entities,
  relations,
  hasDocuments,
  aiConfigured,
}: {
  workspaceId: string;
  entities: Entity[];
  relations: Relation[];
  hasDocuments: boolean;
  aiConfigured: boolean;
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selected, setSelected] = useState<Entity | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nodesRef = useRef<Node[]>([]);
  const hoverRef = useRef<string | null>(null);

  const relatedTo = useMemo(() => {
    if (!selected) return [];
    const names = new Map(entities.map((e) => [e.id, e.name]));
    return relations
      .filter((r) => r.sourceId === selected.id || r.targetId === selected.id)
      .map((r) => ({
        name:
          r.sourceId === selected.id
            ? names.get(r.targetId)
            : names.get(r.sourceId),
        type: r.type,
      }))
      .filter((r): r is { name: string; type: string } => Boolean(r.name));
  }, [selected, relations, entities]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || entities.length === 0) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const dpr = window.devicePixelRatio || 1;
    let width = canvas.clientWidth;
    let height = canvas.clientHeight;

    function resize() {
      if (!canvas) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    const maxMentions = Math.max(...entities.map((e) => e.mentionCount), 1);

    // Seeded from a circle rather than at random, so the layout settles into a
    // similar arrangement each visit instead of jumping around.
    const nodes: Node[] = entities.map((entity, i) => {
      const angle = (i / entities.length) * Math.PI * 2;
      const spread = Math.min(width, height) * 0.32;
      return {
        ...entity,
        x: width / 2 + Math.cos(angle) * spread,
        y: height / 2 + Math.sin(angle) * spread,
        vx: 0,
        vy: 0,
        radius: 5 + (entity.mentionCount / maxMentions) * 13,
      };
    });
    nodesRef.current = nodes;

    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges = relations
      .map((r) => ({ source: byId.get(r.sourceId), target: byId.get(r.targetId) }))
      .filter(
        (e): e is { source: Node; target: Node } =>
          Boolean(e.source) && Boolean(e.target),
      );

    const styles = getComputedStyle(document.documentElement);
    const colors = {
      edge: styles.getPropertyValue("--border-strong").trim() || "#ccc",
      node: styles.getPropertyValue("--accent").trim() || "#4f46e5",
      text: styles.getPropertyValue("--fg-muted").trim() || "#666",
      textStrong: styles.getPropertyValue("--fg").trim() || "#111",
    };

    let frame = 0;
    let running = true;

    function tick() {
      if (!running) return;
      frame++;

      // Repulsion between every pair, capped so dense graphs stay stable.
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const distance = Math.sqrt(dx * dx + dy * dy) || 0.01;

          if (distance < 240) {
            const force = Math.min(900 / (distance * distance), 1.6);
            dx /= distance;
            dy /= distance;
            a.vx -= dx * force;
            a.vy -= dy * force;
            b.vx += dx * force;
            b.vy += dy * force;
          }
        }
      }

      // Attraction along edges.
      for (const edge of edges) {
        const dx = edge.target.x - edge.source.x;
        const dy = edge.target.y - edge.source.y;
        const distance = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const force = (distance - 110) * 0.0016;

        const fx = (dx / distance) * force * distance;
        const fy = (dy / distance) * force * distance;

        edge.source.vx += fx * 0.05;
        edge.source.vy += fy * 0.05;
        edge.target.vx -= fx * 0.05;
        edge.target.vy -= fy * 0.05;
      }

      // Gentle pull to centre, damping, and bounds.
      for (const node of nodes) {
        node.vx += (width / 2 - node.x) * 0.0016;
        node.vy += (height / 2 - node.y) * 0.0016;
        node.vx *= 0.86;
        node.vy *= 0.86;
        node.x = Math.max(node.radius + 4, Math.min(width - node.radius - 4, node.x + node.vx));
        node.y = Math.max(node.radius + 4, Math.min(height - node.radius - 4, node.y + node.vy));
      }

      context!.clearRect(0, 0, width, height);

      context!.strokeStyle = colors.edge;
      context!.globalAlpha = 0.5;
      context!.lineWidth = 1;
      for (const edge of edges) {
        context!.beginPath();
        context!.moveTo(edge.source.x, edge.source.y);
        context!.lineTo(edge.target.x, edge.target.y);
        context!.stroke();
      }
      context!.globalAlpha = 1;

      for (const node of nodes) {
        const active = hoverRef.current === node.id;
        context!.beginPath();
        context!.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        context!.fillStyle = colors.node;
        context!.globalAlpha = active ? 1 : 0.82;
        context!.fill();
        context!.globalAlpha = 1;

        // Label only the significant nodes, or the one under the cursor —
        // labelling everything turns a dense graph into unreadable soup.
        if (active || node.radius > 8) {
          context!.font = `${active ? "600 " : ""}11px ui-sans-serif, system-ui, sans-serif`;
          context!.fillStyle = active ? colors.textStrong : colors.text;
          context!.textAlign = "center";
          context!.fillText(node.name, node.x, node.y + node.radius + 12);
        }
      }

      // The layout converges; stop drawing to avoid burning CPU forever.
      if (frame < 600) requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);

    function findNodeAt(clientX: number, clientY: number): Node | null {
      const rect = canvas!.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      return (
        nodes.find(
          (node) => Math.hypot(node.x - x, node.y - y) <= node.radius + 6,
        ) ?? null
      );
    }

    function onMove(event: MouseEvent) {
      const node = findNodeAt(event.clientX, event.clientY);
      const next = node?.id ?? null;
      if (next !== hoverRef.current) {
        hoverRef.current = next;
        canvas!.style.cursor = node ? "pointer" : "default";
        if (frame >= 600) {
          frame = 590; // Resume briefly so the hover label paints.
          requestAnimationFrame(tick);
        }
      }
    }

    function onClick(event: MouseEvent) {
      const node = findNodeAt(event.clientX, event.clientY);
      if (node) setSelected(node);
    }

    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("click", onClick);
    window.addEventListener("resize", resize);

    return () => {
      running = false;
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("click", onClick);
      window.removeEventListener("resize", resize);
    };
  }, [entities, relations]);

  async function extract() {
    setExtracting(true);
    setError(null);
    try {
      const response = await fetch("/api/knowledge/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Extraction failed.");
      }
      // Extraction runs as a job; the activity page shows its progress.
      router.push("/activity");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed.");
      setExtracting(false);
    }
  }

  if (entities.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
        <Sparkles className="mx-auto h-5 w-5 text-fg-subtle" aria-hidden="true" />
        <h2 className="mt-3 text-[14.5px] font-medium">No concepts yet</h2>
        <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-muted">
          {!hasDocuments
            ? "Index some documents first — concepts are extracted from your content."
            : !aiConfigured
              ? "Concept extraction needs an AI provider. Set HF_TOKEN on the server."
              : "Run extraction to find the concepts across your indexed documents and how they relate."}
        </p>

        {hasDocuments && aiConfigured ? (
          <button
            type="button"
            onClick={extract}
            disabled={extracting}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-[var(--radius)] bg-accent px-4 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {extracting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Extract concepts
          </button>
        ) : null}

        {error ? (
          <p className="mt-3 text-[13px] text-danger">{error}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-[var(--border)] bg-bg-elevated">
        <canvas ref={canvasRef} className="h-[520px] w-full" />
      </div>

      <aside className="hidden w-[240px] shrink-0 lg:block">
        {selected ? (
          <div className="rounded-xl border border-[var(--border)] bg-bg-elevated p-4">
            <h3 className="text-[14px] font-medium">{selected.name}</h3>
            <p className="mt-0.5 text-[12px] capitalize text-fg-subtle">
              {selected.type} · {selected.mentionCount}{" "}
              {selected.mentionCount === 1 ? "mention" : "mentions"}
            </p>

            {selected.mentions.length > 0 ? (
              <>
                <p className="mt-3.5 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                  Mentioned in
                </p>
                <ul className="mt-1.5 space-y-1">
                  {selected.mentions.map((mention) => (
                    <li
                      key={mention.document.id}
                      className="truncate text-[12.5px] text-fg-muted"
                      title={mention.document.title}
                    >
                      {mention.document.title}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {relatedTo.length > 0 ? (
              <>
                <p className="mt-3.5 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
                  Related
                </p>
                <ul className="mt-1.5 space-y-1">
                  {relatedTo.map((relation, i) => (
                    <li key={i} className="truncate text-[12.5px] text-fg-muted">
                      {relation.name}
                      <span className="ml-1 text-fg-subtle">
                        ({relation.type.replace(/_/g, " ")})
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-4">
            <p className="text-[12.5px] leading-relaxed text-fg-muted">
              Click a concept to see where it appears and what it relates to.
              Larger circles are mentioned more often.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
