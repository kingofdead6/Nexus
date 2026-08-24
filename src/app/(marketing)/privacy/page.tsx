import Link from "next/link";
import { PageHeader, Section } from "@/components/marketing/chrome";

export const metadata = {
  title: "Privacy",
  description:
    "What Nexus stores, what leaves your server, and what it never collects.",
};

/**
 * Written for what this software actually does, rather than as a generic SaaS
 * privacy policy. Nexus is self-hosted: the operator of a deployment is the
 * data controller, not the authors of the software.
 */

const SECTIONS = [
  {
    title: "Who holds your data",
    paragraphs: [
      "Nexus is self-hosted software. Whoever runs this deployment controls the database it writes to and the provider credentials it uses. The authors of Nexus operate no service, receive no telemetry, and have no access to any deployment.",
      "If you are using someone else's deployment, they are responsible for that data. If you are running it yourself, everything below happens on infrastructure you control.",
    ],
  },
  {
    title: "What is stored",
    paragraphs: [
      "Your account: name, email address, and a bcrypt hash of your password. The password itself is never stored.",
      "Your content: text extracted from documents you upload or sources you connect, split into chunks, along with vector embeddings of those chunks and metadata such as file paths, page numbers, and line ranges.",
      "Your conversations: questions, generated answers, and the citations attached to them.",
      "Source credentials: OAuth access and refresh tokens for connected sources, encrypted at rest with AES-256-GCM.",
    ],
  },
  {
    title: "What leaves the server",
    paragraphs: [
      "Two kinds of outbound request happen, both to providers the operator configured.",
      "To your AI provider: the passages retrieved for the question you asked, plus the question itself. Never your whole knowledge base. Retrieved content passes a redaction step first, so credential-shaped material is stripped before transmission.",
      "To connected sources: read requests to GitHub or Google Drive to fetch the content you selected for indexing. Nexus never writes to those sources.",
      "Your provider's own data handling is governed by their terms, not by Nexus. Choose providers accordingly.",
    ],
  },
  {
    title: "What is never collected",
    paragraphs: [
      "There is no analytics, no tracking, no crash reporting, and no usage telemetry sent anywhere. No third-party scripts run in the interface.",
      "Application logs deliberately exclude credentials, passwords, tokens, and raw document content. They record operational facts — durations, counts, error types — so an operator can diagnose problems without reading your material.",
    ],
  },
  {
    title: "Deletion",
    paragraphs: [
      "Disconnecting a source deletes its stored credentials immediately. You are asked separately whether to also delete the content indexed from it, and the choice is yours.",
      "Deleting a document removes its versions, chunks, and embeddings.",
      "Deleting a workspace removes everything within it. Deleting your account removes your workspaces where you were the only member, along with all their content.",
    ],
  },
  {
    title: "Cookies",
    paragraphs: [
      "One cookie, holding your session, set HTTP-only and signed. It exists so you stay signed in. There are no advertising or analytics cookies.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <Section className="pb-6 pt-16">
        <PageHeader
          eyebrow="Privacy"
          title="What Nexus knows about you"
          description="Nexus indexes private documents and code, so it should be plain about what it stores and what it sends elsewhere."
        />
      </Section>

      <Section className="py-8">
        <div className="mx-auto max-w-2xl">
          {SECTIONS.map((section) => (
            <div
              key={section.title}
              className="border-t border-[var(--border)] py-8 first:border-t-0 first:pt-0"
            >
              <h2 className="text-lg font-semibold tracking-tight">
                {section.title}
              </h2>
              <div className="mt-3 space-y-3">
                {section.paragraphs.map((paragraph, i) => (
                  <p
                    key={i}
                    className="text-pretty text-[13.5px] leading-relaxed text-fg-muted"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
          ))}

          <div className="border-t border-[var(--border)] pt-8">
            <p className="text-[13px] leading-relaxed text-fg-subtle">
              This describes the behaviour of the software as built. An operator
              can change how a deployment is configured, so if you are using
              someone else&rsquo;s instance, ask them.{" "}
              <Link href="/security" className="text-accent hover:underline">
                Security practices
              </Link>{" "}
              covers the mechanics in more detail.
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
