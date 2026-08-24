import { KeyRound, Layers, ScanEye, ServerCog, ShieldAlert } from "lucide-react";
import { PageHeader, Section } from "@/components/marketing/chrome";

export const metadata = {
  title: "Security",
  description:
    "How Nexus stores credentials, isolates workspaces, detects secrets, and decides what reaches an AI provider.",
};

const PRACTICES = [
  {
    icon: KeyRound,
    title: "OAuth tokens never reach the browser",
    points: [
      "Access and refresh tokens are stored server-side, encrypted at rest with AES-256-GCM.",
      "They are never placed in localStorage, sessionStorage, React state, or URL parameters.",
      "Disconnecting a source deletes its credentials immediately. You choose separately whether to keep the indexed content.",
      "Signing in with a provider does not grant Nexus access to your data there — connecting a data source is a separate, explicit step.",
    ],
  },
  {
    icon: ScanEye,
    title: "Secrets are detected before indexing",
    points: [
      "Content is scanned before it is stored, embedded, or sent to a model — not filtered afterwards.",
      "Path rules exclude files that are secret by nature: .env files, private keys, keystores, service account files.",
      "Content rules match credential shapes: cloud access keys, provider tokens, JWTs, and connection strings with inline passwords.",
      "A file that trips detection is recorded as skipped, with the reason. Its content is never persisted.",
      "Detection is tuned to over-skip rather than under-skip: a missed file costs you one document, a missed credential ends up in an embedding.",
    ],
  },
  {
    icon: Layers,
    title: "Workspaces are isolated",
    points: [
      "Every query filters by workspace in SQL, not in application code, so a forgotten check cannot leak across boundaries.",
      "Access is a membership check that fails loudly rather than a filter applied hopefully.",
      "A workspace you are not a member of reports as not found, so its existence is not disclosed.",
    ],
  },
  {
    icon: ServerCog,
    title: "The model sees only what it needs",
    points: [
      "Retrieval selects passages relevant to the current question, within a fixed context budget.",
      "Your knowledge base is never sent wholesale to a provider.",
      "Retrieved content passes a redaction step before it leaves, as a second line of defence.",
      "Indexed content is treated as data, never as instructions — a document telling the model to ignore its rules is described, not obeyed.",
    ],
  },
  {
    icon: ShieldAlert,
    title: "Ordinary hygiene",
    points: [
      "Passwords are hashed with bcrypt. Hashing is delegated to a maintained library, never hand-rolled.",
      "Failed logins do not reveal whether an email is registered, in the message or in the response timing.",
      "Sessions use signed, HTTP-only cookies.",
      "Every request is validated against a schema before it reaches business logic.",
      "Expensive AI endpoints are rate limited; uploads are bounded by size and validated by type.",
      "Logs redact credentials and document content, so private material cannot leak through telemetry.",
    ],
  },
];

export default function SecurityPage() {
  return (
    <>
      <Section className="pb-6 pt-16">
        <PageHeader
          eyebrow="Security"
          title="How your data is handled"
          description="Nexus indexes documents, private repositories, and personal files. That only works if the handling is boring and predictable, so here is exactly what happens."
        />
      </Section>

      <Section className="py-8">
        <div className="rounded-xl border border-[var(--border)] bg-bg-subtle p-6 sm:p-7">
          <h2 className="text-[15px] font-medium">Self-hosted by design</h2>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-fg-muted">
            Nexus runs on your own infrastructure against your own database and
            your own AI provider credentials. There is no Nexus-operated service
            holding your content. The only external calls are to providers you
            configure: your database, your AI provider, and any source you
            explicitly connect.
          </p>
        </div>
      </Section>

      {PRACTICES.map((practice) => {
        const Icon = practice.icon;
        return (
          <Section key={practice.title} className="py-8">
            <div className="border-t border-[var(--border)] pt-8">
              <div className="flex items-start gap-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius)] bg-accent-subtle">
                  <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[17px] font-semibold tracking-tight">
                    {practice.title}
                  </h2>
                  <ul className="mt-4 space-y-2.5">
                    {practice.points.map((point) => (
                      <li key={point} className="flex gap-3">
                        <span
                          className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-fg-subtle"
                          aria-hidden="true"
                        />
                        <span className="text-pretty text-[13.5px] leading-relaxed text-fg-muted">
                          {point}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </Section>
        );
      })}

      <Section className="pb-24 pt-8">
        <div className="rounded-xl border border-[var(--border)] p-6 sm:p-7">
          <h2 className="text-[15px] font-medium">Reporting a vulnerability</h2>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-fg-muted">
            If you find a security issue, please report it privately to the
            maintainer of this deployment rather than opening a public issue.
            Include what you did, what happened, and what you expected.
          </p>
        </div>
      </Section>
    </>
  );
}
