import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import { decryptSecret } from "@/lib/security/crypto";
import { GitHubClient } from "@/lib/connectors/github/client";

/**
 * Repositories the connected account can read (spec §6).
 *
 * Listing is not indexing: the user must explicitly select which repositories
 * to sync, so nothing here starts any work.
 */
export const GET = handler(async () => {
  const user = await requireUser();

  const account = await prisma.connectedAccount.findFirst({
    where: { userId: user.id, provider: "GITHUB" },
    select: { id: true, accessTokenEncrypted: true, metadata: true },
  });

  if (!account?.accessTokenEncrypted) {
    throw errors.notFound("A connected GitHub account");
  }

  const client = new GitHubClient(decryptSecret(account.accessTokenEncrypted));
  const repositories = await client.listRepositories();

  return ok({
    account: { id: account.id, metadata: account.metadata },
    repositories,
  });
});
