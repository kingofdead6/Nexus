"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  Check,
  Copy,
  RefreshCw,
  Square,
} from "lucide-react";
import type { CitationSource } from "@/lib/rag/citations";
import { Answer } from "./answer";
import { SourceList } from "./source-list";
import { ScopePicker, type Scope } from "./scope-picker";
import { ModePicker, type Mode } from "./mode-picker";
import { SourceViewer } from "./source-viewer";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/**
 * Conversation view (spec §16).
 *
 * Streaming is consumed as Server-Sent Events so sources can render before the
 * first token of the answer.
 */

export interface ChatMessageView {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: CitationSource[];
  error?: string | null;
  latencyMs?: number | null;
  pending?: boolean;
}

export function ChatView({
  workspaceId,
  conversationId: initialConversationId,
  initialMessages,
  initialQuestion,
  sources,
  hasKnowledge,
  aiConfigured,
}: {
  workspaceId: string;
  conversationId?: string;
  initialMessages: ChatMessageView[];
  initialQuestion?: string;
  sources: Array<{ id: string; name: string; type: string }>;
  hasKnowledge: boolean;
  aiConfigured: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessageView[]>(initialMessages);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [scope, setScope] = useState<Scope>({ kind: "all" });
  const [mode, setMode] = useState<Mode>("ASK");
  const [viewing, setViewing] = useState<CitationSource | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, scrollToBottom]);

  const send = useCallback(
    async (question: string) => {
      if (question.trim().length === 0 || streaming) return;

      setInput("");
      setStreaming(true);

      const userMessage: ChatMessageView = {
        id: `local-user-${Date.now()}`,
        role: "USER",
        content: question,
        citations: [],
      };
      const assistantId = `local-assistant-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        userMessage,
        {
          id: assistantId,
          role: "ASSISTANT",
          content: "",
          citations: [],
          pending: true,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            workspaceId,
            conversationId,
            question,
            mode,
            scope: toScopeFilter(scope),
          }),
        });

        if (!response.ok || !response.body) {
          const body = await response.json().catch(() => null);
          throw new Error(
            body?.error?.message ?? "Nexus couldn't reach the AI provider.",
          );
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame.trim();
            if (!line.startsWith("data:")) continue;

            let event: Record<string, unknown>;
            try {
              event = JSON.parse(line.slice(5).trim());
            } catch {
              continue;
            }

            if (event.type === "conversation") {
              setConversationId(event.conversationId as string);
            } else if (event.type === "sources") {
              const eventSources = event.sources as CitationSource[];
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, citations: eventSources } : m,
                ),
              );
            } else if (event.type === "delta") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + (event.delta as string) }
                    : m,
                ),
              );
            } else if (event.type === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        id: (event.messageId as string) ?? m.id,
                        citations:
                          (event.citations as CitationSource[]) ?? m.citations,
                        error: (event.error as string) ?? null,
                        latencyMs: event.latencyMs as number,
                        pending: false,
                      }
                    : m,
                ),
              );
            }
          }
        }
      } catch (error) {
        const aborted =
          error instanceof DOMException && error.name === "AbortError";

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  pending: false,
                  error: aborted
                    ? null
                    : error instanceof Error
                      ? error.message
                      : "Something went wrong.",
                }
              : m,
          ),
        );
      } finally {
        setStreaming(false);
        abortRef.current = null;
        // Refresh so a newly created conversation appears in the sidebar.
        router.refresh();
      }
    },
    [conversationId, mode, router, scope, streaming, workspaceId],
  );

  // A question handed over from the dashboard runs once on mount.
  const autoSent = useRef(false);
  useEffect(() => {
    if (initialQuestion && !autoSent.current && messages.length === 0) {
      autoSent.current = true;
      void send(initialQuestion);
    }
  }, [initialQuestion, messages.length, send]);

  function stop() {
    abortRef.current?.abort();
  }

  function regenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === "USER");
    if (!lastUser) return;
    // Drop the previous answer so the new one replaces it visually.
    setMessages((prev) => {
      const index = prev.findLastIndex((m) => m.role === "USER");
      return index === -1 ? prev : prev.slice(0, index);
    });
    void send(lastUser.content);
  }

  const empty = messages.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
          {empty ? (
            <EmptyPrompt
              hasKnowledge={hasKnowledge}
              aiConfigured={aiConfigured}
              onPick={(q) => void send(q)}
            />
          ) : (
            <div className="space-y-7">
              {messages.map((message) =>
                message.role === "USER" ? (
                  <div key={message.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-accent px-3.5 py-2.5 text-[14.5px] leading-relaxed text-accent-fg sm:max-w-[85%] sm:px-4">
                      {message.content}
                    </div>
                  </div>
                ) : (
                  <div key={message.id} className="animate-fade-in">
                    {message.citations.length > 0 ? (
                      <SourceList
                        sources={message.citations}
                        onSelect={setViewing}
                      />
                    ) : null}

                    {message.pending && message.content.length === 0 ? (
                      <div className="flex items-center gap-2 text-[13.5px] text-fg-muted">
                        <Spinner />
                        {message.citations.length > 0
                          ? "Reading sources…"
                          : "Searching your knowledge…"}
                      </div>
                    ) : (
                      <Answer
                        content={message.content}
                        sources={message.citations}
                        onCitationClick={setViewing}
                        streaming={message.pending}
                      />
                    )}

                    {message.error ? (
                      <p className="mt-3 rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
                        {message.error}
                      </p>
                    ) : null}

                    {!message.pending && message.content.length > 0 ? (
                      <MessageActions
                        content={message.content}
                        onRegenerate={regenerate}
                        disabled={streaming}
                      />
                    ) : null}
                  </div>
                ),
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-[var(--border)] bg-bg">
        <div className="mx-auto w-full max-w-3xl px-4 py-3 sm:px-6 sm:py-4">
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <ModePicker value={mode} onChange={setMode} disabled={streaming} />
            <ScopePicker
              value={scope}
              onChange={setScope}
              sources={sources}
              disabled={streaming}
            />
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
            className="relative"
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                const el = event.target;
                el.style.height = "auto";
                el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
              }}
              onKeyDown={(event) => {
                // Enter sends; Shift+Enter makes a new line.
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              disabled={!aiConfigured}
              placeholder={
                aiConfigured
                  ? "Ask Nexus…"
                  : "Set HF_TOKEN on the server to ask questions"
              }
              className="w-full resize-none rounded-xl border border-[var(--border)] bg-bg-elevated py-3 pl-4 pr-12 text-[14.5px] leading-relaxed outline-none transition-colors placeholder:text-fg-subtle focus:border-accent disabled:opacity-60"
            />

            {streaming ? (
              <button
                type="button"
                onClick={stop}
                aria-label="Stop generating"
                className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-bg-elevated transition-colors hover:bg-bg-subtle"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={input.trim().length === 0 || !aiConfigured}
                aria-label="Send"
                className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </form>

          <p className="mt-2 text-center text-[11.5px] text-fg-subtle">
            Answers come from your indexed content. Follow a citation to verify.
          </p>
        </div>
      </div>

      {viewing ? (
        <SourceViewer source={viewing} onClose={() => setViewing(null)} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

function MessageActions({
  content,
  onRegenerate,
  disabled,
}: {
  content: string;
  onRegenerate: () => void;
  disabled: boolean;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="mt-3 flex items-center gap-1">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(content);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          } catch {
            /* clipboard unavailable */
          }
        }}
        className="flex items-center gap-1.5 rounded px-2 py-1 text-[12px] text-fg-subtle transition-colors hover:bg-bg-subtle hover:text-fg"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3" aria-hidden="true" /> Copied
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" aria-hidden="true" /> Copy
          </>
        )}
      </button>
      <button
        type="button"
        onClick={onRegenerate}
        disabled={disabled}
        className="flex items-center gap-1.5 rounded px-2 py-1 text-[12px] text-fg-subtle transition-colors hover:bg-bg-subtle hover:text-fg disabled:opacity-40"
      >
        <RefreshCw className="h-3 w-3" aria-hidden="true" /> Regenerate
      </button>
    </div>
  );
}

const STARTERS = [
  "Summarise what I have indexed.",
  "What are the main topics across my documents?",
  "Where is authentication implemented?",
];

function EmptyPrompt({
  hasKnowledge,
  aiConfigured,
  onPick,
}: {
  hasKnowledge: boolean;
  aiConfigured: boolean;
  onPick: (question: string) => void;
}) {
  return (
    <div className="py-10">
      <h1 className="text-[22px] font-semibold tracking-tight">Ask Nexus</h1>
      <p className="mt-1.5 text-[14px] text-fg-muted">
        {hasKnowledge
          ? "Questions are answered from your indexed content, with citations."
          : "Nothing is indexed yet — add a source first and answers will cite it."}
      </p>

      {!aiConfigured ? (
        <p className="mt-4 rounded-[var(--radius)] bg-danger-subtle px-3.5 py-2.5 text-[13px] text-danger">
          No AI provider is configured. Set HF_TOKEN in the server environment
          to enable answers.
        </p>
      ) : hasKnowledge ? (
        <div className="mt-6 space-y-1.5">
          {STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => onPick(starter)}
              className={cn(
                "block w-full rounded-[var(--radius)] border border-[var(--border)]",
                "px-3.5 py-2.5 text-left text-[13.5px] text-fg-muted",
                "transition-colors hover:border-accent hover:bg-bg-subtle hover:text-fg",
              )}
            >
              {starter}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function toScopeFilter(scope: Scope) {
  if (scope.kind === "all") return undefined;
  if (scope.kind === "sourceType") return { sourceTypes: [scope.sourceType] };
  if (scope.kind === "source") return { dataSourceIds: [scope.sourceId] };
  return undefined;
}
