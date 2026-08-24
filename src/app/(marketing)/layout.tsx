import { getCurrentUser } from "@/lib/auth/session";
import { MarketingFooter, MarketingHeader } from "@/components/marketing/chrome";

/**
 * Public site layout. The header adapts to session state so a signed-in
 * visitor gets "Open Nexus" rather than being asked to sign up again.
 */
export default async function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  return (
    <div className="flex min-h-screen flex-col">
      <MarketingHeader signedIn={Boolean(user)} />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}
