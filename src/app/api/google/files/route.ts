import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import { GoogleDriveClient } from "@/lib/connectors/google-drive/client";
import { getDriveAccessToken } from "@/lib/connectors/google-drive/sync";

/** Browses the Drive hierarchy so the user can choose folders (spec §9). */
export const GET = handler(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);

  const folderId = z
    .string()
    .min(1)
    .default("root")
    .parse(url.searchParams.get("folderId") ?? "root");

  const account = await prisma.connectedAccount.findFirst({
    where: { userId: user.id, provider: "GOOGLE_DRIVE" },
    select: { id: true, metadata: true },
  });

  if (!account) throw errors.notFound("A connected Google Drive account");

  const client = new GoogleDriveClient(await getDriveAccessToken(account.id));
  const entries = await client.listFiles(folderId);

  return ok({
    account: { id: account.id, metadata: account.metadata },
    folders: entries.filter((entry) => entry.isFolder),
    files: entries.filter((entry) => !entry.isFolder),
  });
});
