import type { NavSection } from "@/components/shell/SideNav";

const agencySection = (extra: NavSection["items"] = []): NavSection => ({
  heading: "Agency",
  items: [
    { label: "All clients", href: "/admin", icon: "clients", exact: true },
    { label: "Add client", href: "/admin/onboarding", icon: "onboarding" },
    { label: "Agreements", href: "/admin/agreements", icon: "agreements" },
    ...extra,
  ],
});

// Left nav for a client workspace. Agency admins also get the agency links
// and a shortcut to this client's dashboard layout editor.
export function workspaceNav(slug: string, isAdmin: boolean): NavSection[] {
  const base = `/${slug}`;
  const sections: NavSection[] = [
    {
      items: [
        { label: "Overview", href: base, icon: "overview", exact: true },
        {
          label: "Reporting",
          href: `${base}/reporting`,
          icon: "reporting",
          match: [`${base}/explore`, `${base}/reports`],
          children: [
            { label: "Summary", href: `${base}/reporting` },
            { label: "Queries", href: `${base}/explore/queries` },
            { label: "Pages", href: `${base}/explore/pages` },
            { label: "Monthly reports", href: `${base}/reports` },
          ],
        },
        { label: "Local", href: `${base}/local`, icon: "local" },
        { label: "Files", href: `${base}/files`, icon: "files" },
        {
          label: "Proposals & Agreements",
          href: `${base}/agreements`,
          icon: "agreements",
        },
        { label: "Billing", href: `${base}/billing`, icon: "billing", soon: true },
      ],
    },
  ];
  if (isAdmin) {
    sections.push(
      agencySection([
        { label: "Edit layout", href: `/admin/${slug}/layout`, icon: "layout" },
        { label: "Client settings", href: `/admin/${slug}/settings`, icon: "settings" },
        { label: "Local grid setup", href: `/admin/${slug}/local`, icon: "local" },
      ]),
    );
  }
  return sections;
}

export function adminNav(): NavSection[] {
  return [agencySection()];
}
