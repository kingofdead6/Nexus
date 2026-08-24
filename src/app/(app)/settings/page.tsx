import { CircleCheck, CircleAlert } from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getConfig, getIntegrationAvailability } from "@/lib/config";
import { getWorkspaceStats } from "@/lib/workspace/service";
import { PageShell } from "@/components/layout/page-header";
import { WorkspaceSettings } from "@/components/settings/workspace-settings";
import { AccountSettings } from "@/components/settings/account-settings";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { AiSettings } from "@/components/settings/ai-settings";
import { getUserAiSettings } from "@/lib/ai/user-credentials";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { user, workspace, role } = await getWorkspaceContext();
  const [stats, integrations, aiSettings] = await Promise.all([
    getWorkspaceStats(workspace.id),
    Promise.resolve(getIntegrationAvailability()),
    getUserAiSettings(user.id),
  ]);

  const config = getConfig();

  return (
    <PageShell
      title="Settings"
      description="Workspace, account, and the configuration this server is running with."
    >
      <div className="space-y-10">
        <Section title="Workspace">
          <WorkspaceSettings
            workspaceId={workspace.id}
            name={workspace.name}
            slug={workspace.slug}
            role={role}
            stats={stats}
          />
        </Section>

        <Section
          title="AI provider"
          description="Use your own Hugging Face token so inference is billed to your account."
        >
          <AiSettings {...aiSettings} />
        </Section>

        <Section title="Account">
          <AccountSettings name={user.name} email={user.email} />
        </Section>

        <Section title="Appearance">
          <ThemeToggle />
        </Section>

        <Section
          title="Server configuration"
          description="Read-only. These come from the server environment and change only there."
        >
          <div className="space-y-2">
            <ConfigRow
              label="Server AI token"
              value={integrations.ai ? "Configured" : "Not set"}
              ok={integrations.ai}
              hint={
                integrations.ai
                  ? "Used by anyone who has not added their own token above."
                  : "No server-wide fallback. Each user must add their own token."
              }
            />
            <ConfigRow
              label="Default chat model"
              value={config.HF_CHAT_MODEL}
              ok
            />
            <ConfigRow
              label="Embedding model"
              value={`${config.HF_EMBEDDING_MODEL} (${config.HF_EMBEDDING_DIMENSIONS}d)`}
              ok
            />
            <ConfigRow
              label="GitHub"
              value={integrations.github ? "Configured" : "Not configured"}
              ok={integrations.github}
              hint={
                integrations.github
                  ? undefined
                  : "Set GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET."
              }
            />
            <ConfigRow
              label="Google Drive"
              value={integrations.googleDrive ? "Configured" : "Not configured"}
              ok={integrations.googleDrive}
              hint={
                integrations.googleDrive
                  ? undefined
                  : "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."
              }
            />
            <ConfigRow
              label="Chunk size"
              value={`${config.CHUNK_SIZE} chars (code ${config.CODE_CHUNK_SIZE})`}
              ok
            />
            <ConfigRow
              label="Retrieval"
              value={`${config.RETRIEVAL_LIMIT} passages · ${config.CONTEXT_TOKEN_BUDGET} token budget`}
              ok
            />
            <ConfigRow
              label="Upload limit"
              value={`${Math.round(config.MAX_UPLOAD_BYTES / 1024 / 1024)} MB per file`}
              ok
            />
          </div>
        </Section>
      </div>
    </PageShell>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
        {title}
      </h2>
      {description ? (
        <p className="mt-1 text-[12.5px] text-fg-muted">{description}</p>
      ) : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function ConfigRow({
  label,
  value,
  ok,
  hint,
}: {
  label: string;
  value: string;
  ok: boolean;
  hint?: string;
}) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-3.5 py-2.5">
      <div className="flex items-center gap-2.5">
        {ok ? (
          <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
        ) : (
          <CircleAlert className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
        )}
        <span className="text-[13px] text-fg-muted">{label}</span>
        <span
          className={cn(
            "ml-auto truncate font-mono text-[12.5px]",
            ok ? "text-fg" : "text-fg-subtle",
          )}
        >
          {value}
        </span>
      </div>
      {hint ? (
        <p className="mt-1.5 pl-6 text-[12px] text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  );
}
