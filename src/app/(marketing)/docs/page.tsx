import Link from "next/link";
import { PageHeader, Section } from "@/components/marketing/chrome";

export const metadata = {
  title: "Documentation",
  description:
    "Set up Nexus: database, AI provider, and optional GitHub and Google Drive connectors.",
};

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-bg-inset px-4 py-3">
      <code className="font-mono text-[12.5px] leading-relaxed text-fg">
        {children}
      </code>
    </pre>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[12px] font-medium tabular-nums text-fg-muted">
        {n}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <h3 className="text-[15px] font-medium">{title}</h3>
        <div className="mt-2.5 space-y-3 text-[13.5px] leading-relaxed text-fg-muted">
          {children}
        </div>
      </div>
    </div>
  );
}

export default function DocsPage() {
  return (
    <>
      <Section className="pb-6 pt-16">
        <PageHeader
          eyebrow="Documentation"
          title="Setting up Nexus"
          description="Nexus needs a PostgreSQL database with pgvector and an AI provider token. GitHub and Google Drive are optional and can be added later."
        />
      </Section>

      <Section className="py-8">
        <div className="space-y-9 border-t border-[var(--border)] pt-9">
          <Step n={1} title="Requirements">
            <p>
              Node.js 20 or newer, and PostgreSQL 14+ with the{" "}
              <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12.5px]">
                vector
              </code>{" "}
              extension available. Managed Postgres from Neon or Supabase works;
              so does a local instance via Docker.
            </p>
            <Code>{`docker compose up -d`}</Code>
          </Step>

          <Step n={2} title="Install and configure">
            <p>
              Copy the example environment file and fill in the required values.
              The file is git-ignored and must never be committed.
            </p>
            <Code>{`npm install
cp .env.example .env`}</Code>
            <p>Generate the two secrets Nexus needs:</p>
            <Code>{`# Session signing key
npx auth secret

# Token encryption key (32 bytes)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`}</Code>
          </Step>

          <Step n={3} title="Point at your database">
            <p>
              Set{" "}
              <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12.5px]">
                DATABASE_URL
              </code>{" "}
              to your connection string. Nexus enables the pgvector extension as
              part of its first migration.
            </p>
            <Code>{`DATABASE_URL=postgresql://user:password@host:5432/nexus`}</Code>
          </Step>

          <Step n={4} title="Configure the AI provider">
            <p>
              Nexus uses Hugging Face Inference Providers by default. Create a
              token with permission to call Inference Providers, then set the
              models you want. Nothing is hardcoded — changing models is an
              environment edit.
            </p>
            <Code>{`HF_TOKEN=your_token_here
HF_BASE_URL=https://router.huggingface.co/v1
HF_CHAT_MODEL=meta-llama/Llama-3.3-70B-Instruct
HF_EMBEDDING_MODEL=intfloat/multilingual-e5-large
HF_EMBEDDING_DIMENSIONS=1024`}</Code>
            <p className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-subtle px-3.5 py-2.5">
              <strong className="font-medium text-fg">Important:</strong>{" "}
              <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12.5px]">
                HF_EMBEDDING_DIMENSIONS
              </code>{" "}
              must match your embedding model&rsquo;s real output size. The
              database column is created at that width, so changing it later
              means a migration and re-embedding everything.
            </p>
          </Step>

          <Step n={5} title="Run migrations and start">
            <Code>{`npx prisma migrate deploy
npm run dev`}</Code>
            <p>
              Open{" "}
              <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12.5px]">
                http://localhost:3000
              </code>
              , create an account, and upload a document. A workspace is created
              for you automatically.
            </p>
          </Step>
        </div>
      </Section>

      <Section className="py-8">
        <div className="border-t border-[var(--border)] pt-9">
          <h2 className="text-xl font-semibold tracking-tight">
            Optional connectors
          </h2>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-fg-muted">
            Nexus runs without these. Each appears as unavailable in the
            interface until its credentials are configured, rather than failing
            when you click it.
          </p>

          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            <div>
              <h3 className="text-[15px] font-medium">GitHub</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">
                Register a GitHub App with read-only repository permissions
                (Contents: Read, Metadata: Read) and set its callback URL to{" "}
                <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12px]">
                  /api/github/callback
                </code>
                .
              </p>
              <div className="mt-3">
                <Code>{`GITHUB_APP_ID=
GITHUB_APP_CLIENT_ID=
GITHUB_APP_CLIENT_SECRET=
GITHUB_PRIVATE_KEY=`}</Code>
              </div>
            </div>

            <div>
              <h3 className="text-[15px] font-medium">Google Drive</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">
                In Google Cloud Console, enable the Drive API and create an
                OAuth client for a web application with the{" "}
                <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12px]">
                  drive.readonly
                </code>{" "}
                scope.
              </p>
              <div className="mt-3">
                <Code>{`GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=`}</Code>
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section className="py-8">
        <div className="border-t border-[var(--border)] pt-9">
          <h2 className="text-xl font-semibold tracking-tight">Tuning</h2>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-fg-muted">
            Cost and quality settings are environment variables, so they can be
            adjusted without touching code. The defaults are reasonable for a
            personal knowledge base.
          </p>
          <div className="mt-4">
            <Code>{`CHUNK_SIZE=1200            # characters per prose chunk
CHUNK_OVERLAP=200          # overlap preserving context at seams
CODE_CHUNK_SIZE=1600       # code chunks run larger
RETRIEVAL_LIMIT=12         # passages considered per question
CONTEXT_TOKEN_BUDGET=6000  # ceiling on context sent to the model
MAX_UPLOAD_BYTES=26214400  # 25 MB`}</Code>
          </div>
        </div>
      </Section>

      <Section className="pb-24 pt-8">
        <div className="rounded-xl border border-[var(--border)] bg-bg-subtle p-6 sm:p-7">
          <h2 className="text-[15px] font-medium">Troubleshooting</h2>
          <dl className="mt-4 space-y-4">
            <div>
              <dt className="text-[13.5px] font-medium">
                Migration fails with an extension error
              </dt>
              <dd className="mt-1 text-[13.5px] leading-relaxed text-fg-muted">
                Your database user needs permission to create extensions. On
                managed Postgres, run{" "}
                <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12px]">
                  CREATE EXTENSION vector;
                </code>{" "}
                once as an admin, then re-run the migration.
              </dd>
            </div>
            <div>
              <dt className="text-[13.5px] font-medium">
                Embeddings fail with a dimension mismatch
              </dt>
              <dd className="mt-1 text-[13.5px] leading-relaxed text-fg-muted">
                Your model&rsquo;s output size does not match{" "}
                <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12px]">
                  HF_EMBEDDING_DIMENSIONS
                </code>
                . Verify the model&rsquo;s real dimension, correct the value,
                and re-index.
              </dd>
            </div>
            <div>
              <dt className="text-[13.5px] font-medium">
                A file was skipped for security
              </dt>
              <dd className="mt-1 text-[13.5px] leading-relaxed text-fg-muted">
                Secret detection matched credential material. This is intended.
                Remove the credential, or exclude the file via the source&rsquo;s
                ignore patterns.
              </dd>
            </div>
          </dl>
        </div>

        <p className="mt-6 text-[13px] text-fg-subtle">
          Deeper reference lives in the repository under{" "}
          <code className="rounded bg-bg-inset px-1 py-0.5 font-mono text-[12px]">
            docs/
          </code>
          : architecture, the AI pipeline, connectors, and security.{" "}
          <Link href="/signup" className="text-accent hover:underline">
            Or just create an account
          </Link>
          .
        </p>
      </Section>
    </>
  );
}
