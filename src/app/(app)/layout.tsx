import { getWorkspaceContext } from "@/lib/workspace/context";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { CommandPalette } from "@/components/layout/command-palette";

/**
 * Application shell. Everything behind authentication renders inside this
 * layout, so navigation and workspace context are resolved once per request.
 *
 * The same Sidebar is used at every width: fixed beside the content on large
 * screens, and inside a drawer below `lg`. One implementation, so the two
 * cannot drift apart.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, workspaces, workspace } = await getWorkspaceContext();

  const sidebar = (
    <Sidebar
      workspaces={workspaces}
      currentWorkspaceId={workspace.id}
      userName={user.name}
      userEmail={user.email}
    />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden lg:flex-row">
      {/* Drawer and top bar, below lg */}
      <MobileNav sidebar={sidebar} />

      {/* Fixed sidebar, lg and up */}
      <div className="hidden lg:flex">{sidebar}</div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        {children}
      </div>

      <CommandPalette workspaceId={workspace.id} />
    </div>
  );
}
