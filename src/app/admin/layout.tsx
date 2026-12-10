import { requireAgencyAdmin } from "@/lib/auth/admin";
import { AppShell } from "@/components/shell/AppShell";
import { adminNav } from "@/lib/nav";

export const metadata = { title: { default: "Agency · Client Hub", template: "%s · Client Hub" } };

// Shell for the agency-admin area. Every admin page still calls
// requireAgencyAdmin() itself; this gate only keeps the nav from rendering
// for anyone else.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAgencyAdmin();
  return (
    <AppShell sections={adminNav()} email={user.email}>
      {children}
    </AppShell>
  );
}
