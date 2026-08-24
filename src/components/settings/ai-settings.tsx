"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  saveAiTokenAction,
  clearAiTokenAction,
  saveChatModelAction,
  type AiSettingsResult,
} from "@/lib/ai/actions";
import { cn } from "@/lib/utils/cn";

/**
 * Per-user AI credentials (spec §2).
 *
 * The token is write-only from the client's perspective: it is submitted and
 * then only ever displayed as a masked hint. The server never sends it back.
 */

export function AiSettings({
  hasOwnToken,
  tokenHint,
  chatModel,
  defaultChatModel,
  serverTokenAvailable,
}: {
  hasOwnToken: boolean;
  tokenHint: string | null;
  chatModel: string | null;
  defaultChatModel: string;
  serverTokenAvailable: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    AiSettingsResult | null,
    FormData
  >(saveAiTokenAction, null);

  const [revealed, setRevealed] = useState(false);
  const [model, setModel] = useState(chatModel ?? "");
  const [modelSaved, setModelSaved] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function removeToken() {
    startTransition(async () => {
      await clearAiTokenAction();
      router.refresh();
    });
  }

  function saveModel() {
    startTransition(async () => {
      await saveChatModelAction(model.trim() || null);
      setModelSaved(true);
      setTimeout(() => setModelSaved(false), 2000);
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {/* Which credential is actually in use */}
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {hasOwnToken ? (
                <CircleCheck
                  className="h-3.5 w-3.5 shrink-0 text-success"
                  aria-hidden="true"
                />
              ) : serverTokenAvailable ? (
                <CircleCheck
                  className="h-3.5 w-3.5 shrink-0 text-fg-subtle"
                  aria-hidden="true"
                />
              ) : (
                <CircleAlert
                  className="h-3.5 w-3.5 shrink-0 text-warning"
                  aria-hidden="true"
                />
              )}
              <h3 className="text-[14px] font-medium">
                {hasOwnToken
                  ? "Using your token"
                  : serverTokenAvailable
                    ? "Using this server's token"
                    : "No token configured"}
              </h3>
            </div>

            <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-fg-muted">
              {hasOwnToken ? (
                <>
                  Inference is billed to your Hugging Face account. Stored
                  encrypted; it is never shown again after saving.
                </>
              ) : serverTokenAvailable ? (
                <>
                  Questions work using the token this server was configured
                  with. Add your own to bill inference to your account instead.
                </>
              ) : (
                <>
                  Questions cannot be answered until a token is provided, here
                  or on the server. Uploading still works, but nothing can be
                  embedded or asked.
                </>
              )}
            </p>
          </div>

          {hasOwnToken ? (
            <div className="flex shrink-0 items-center gap-2">
              <code className="rounded bg-bg-inset px-2 py-1 font-mono text-[12px] text-fg-muted">
                {tokenHint ?? "hf_…"}
              </code>
              <button
                type="button"
                onClick={removeToken}
                disabled={isPending}
                title="Remove your token"
                aria-label="Remove your token"
                className="flex h-7 w-7 items-center justify-center rounded text-fg-subtle transition-colors hover:bg-danger-subtle hover:text-danger disabled:opacity-40"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Token entry */}
      <form
        action={formAction}
        className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated p-4"
      >
        <label htmlFor="hf-token" className="block text-[13px] font-medium">
          {hasOwnToken ? "Replace your token" : "Your Hugging Face token"}
        </label>

        <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
          Create one at{" "}
          <a
            href="https://huggingface.co/settings/tokens"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-accent hover:underline"
          >
            huggingface.co/settings/tokens
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>{" "}
          with permission to call Inference Providers.
        </p>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <input
              id="hf-token"
              name="token"
              type={revealed ? "text" : "password"}
              placeholder="hf_..."
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-full rounded-[var(--radius)] border border-[var(--border)] bg-bg px-3 pr-9 font-mono text-[13px] outline-none transition-colors focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setRevealed((v) => !v)}
              aria-label={revealed ? "Hide token" : "Show token"}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-fg-subtle hover:text-fg"
            >
              {revealed ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          <button
            type="submit"
            disabled={pending}
            className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius)] bg-accent px-4 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : null}
            {pending ? "Verifying…" : "Save token"}
          </button>
        </div>

        {state ? (
          <p
            className={cn(
              "mt-2.5 rounded-[var(--radius)] px-3 py-2 text-[12.5px]",
              state.ok
                ? "bg-[color-mix(in_oklch,var(--success)_12%,transparent)] text-success"
                : "bg-danger-subtle text-danger",
            )}
          >
            {state.ok
              ? `Token verified${state.accountName ? ` for ${state.accountName}` : ""} and saved.`
              : state.error}
          </p>
        ) : null}
      </form>

      {/* Chat model */}
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated p-4">
        <label htmlFor="chat-model" className="block text-[13px] font-medium">
          Chat model
        </label>
        <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
          Leave empty to use this server&rsquo;s default (
          <code className="font-mono text-[11.5px]">{defaultChatModel}</code>).
        </p>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            id="chat-model"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder={defaultChatModel}
            spellCheck={false}
            className="h-9 flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-bg px-3 font-mono text-[12.5px] outline-none transition-colors focus:border-accent"
          />
          <button
            type="button"
            onClick={saveModel}
            disabled={isPending || model.trim() === (chatModel ?? "")}
            className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] px-4 text-[13px] font-medium transition-colors hover:bg-bg-subtle disabled:opacity-40"
          >
            {modelSaved ? (
              <CircleCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : null}
            {modelSaved ? "Saved" : "Save"}
          </button>
        </div>

        {/* The embedding model is a server setting: the vector column has a
            fixed dimension, so changing it per user would break storage. */}
        <p className="mt-2.5 text-[12px] leading-relaxed text-fg-subtle">
          The embedding model is set server-side and cannot be changed per user,
          because the vector index has a fixed dimension.
        </p>
      </div>
    </div>
  );
}
