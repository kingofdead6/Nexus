import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { errors } from "@/lib/errors";
import { fail } from "@/lib/api/respond";
import { buildAuthorizationUrl } from "@/lib/connectors/google-drive/client";
import { createOAuthState } from "@/lib/connectors/oauth-state";

/** Starts the Google Drive authorisation flow (spec §9). */
export async function GET() {
  let target: string;

  try {
    await requireUser();

    if (!getIntegrationAvailability().googleDrive) {
      throw errors.integrationNotConfigured("Google Drive", [
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
      ]);
    }

    const { workspace } = await getWorkspaceContext();
    const state = await createOAuthState({
      provider: "google_drive",
      workspaceId: workspace.id,
    });
    target = buildAuthorizationUrl(state);
  } catch (error) {
    return fail(error);
  }

  // redirect() throws, so it must sit outside the try block.
  redirect(target);
}
