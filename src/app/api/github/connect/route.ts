import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { errors } from "@/lib/errors";
import { fail } from "@/lib/api/respond";
import { buildAuthorizationUrl } from "@/lib/connectors/github/client";
import { createOAuthState } from "@/lib/connectors/oauth-state";

/** Starts the GitHub authorisation flow (spec §6). */
export async function GET() {
  let target: string;
  try {
    await requireUser();

    if (!getIntegrationAvailability().github) {
      throw errors.integrationNotConfigured("GitHub", [
        "GITHUB_APP_CLIENT_ID",
        "GITHUB_APP_CLIENT_SECRET",
      ]);
    }

    const { workspace } = await getWorkspaceContext();
    const state = await createOAuthState({
      provider: "github",
      workspaceId: workspace.id,
    });
    target = buildAuthorizationUrl(state);
  } catch (error) {
    return fail(error);
  }

  // redirect() throws, so it must sit outside the try block.
  redirect(target);
}
