import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { LogOut } from "lucide-react";
import { SideNav, type NavSection } from "./SideNav";
import { MobileMenu } from "./MobileMenu";
import { PRODUCT_NAME } from "@/lib/brand";

export type ShellWorkspace = {
  name: string;
  logo_url: string | null;
  primary_color: string | null;
};

function Logo() {
  return (
    <Link href="/" className="block" aria-label={`Ridgeline ${PRODUCT_NAME} home`}>
      <Image
        src="/brand/ridgeline-logo-white.png"
        alt="Ridgeline Digital Marketing"
        width={1032}
        height={166}
        priority
        className="h-auto w-[168px]"
      />
      <span className="mt-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-rust-300">
        {PRODUCT_NAME}
      </span>
    </Link>
  );
}

// The client's own mark (logo or colour swatch) and name, so each workspace
// keeps its branding inside the Ridgeline shell.
function WorkspaceBadge({ workspace }: { workspace: ShellWorkspace }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
      {workspace.logo_url ? (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white p-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={workspace.logo_url} alt="" className="max-h-full max-w-full object-contain" />
        </span>
      ) : (
        <span
          className="h-9 w-9 shrink-0 rounded-md border border-white/10"
          style={{ backgroundColor: workspace.primary_color ?? "#1c3753" }}
          aria-hidden
        />
      )}
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide text-ash/70">Client</span>
        <span className="block truncate text-sm font-semibold text-white" title={workspace.name}>
          {workspace.name}
        </span>
      </span>
    </div>
  );
}

function SignOut({ email }: { email?: string | null }) {
  return (
    <div className="border-t border-white/10 pt-4">
      {email && (
        <p className="truncate px-3 text-xs text-ash/80" title={email}>
          {email}
        </p>
      )}
      <form action="/auth/signout" method="post" className="mt-1">
        <button
          type="submit"
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ash hover:bg-white/5 hover:text-white"
        >
          <LogOut className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
          Sign out
        </button>
      </form>
    </div>
  );
}

// Signed-in app frame: Oxford Blue sidebar with the Ridgeline logo, the
// section nav, and sign-out; a top bar with a drawer on small screens.
export function AppShell({
  sections,
  workspace,
  email,
  children,
}: {
  sections: NavSection[];
  workspace?: ShellWorkspace;
  email?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen md:flex">
      <aside data-shell-chrome className="hidden w-64 shrink-0 flex-col gap-6 bg-oxford px-4 py-6 md:sticky md:top-0 md:flex md:h-screen md:overflow-y-auto">
        <div className="px-3">
          <Logo />
        </div>
        {workspace && <WorkspaceBadge workspace={workspace} />}
        <div className="flex-1">
          <SideNav sections={sections} />
        </div>
        <SignOut email={email} />
      </aside>

      <header data-shell-chrome className="relative flex items-center justify-between bg-oxford px-4 py-3 md:hidden">
        <Link href="/" aria-label={`Ridgeline ${PRODUCT_NAME} home`}>
          <Image
            src="/brand/ridgeline-logo-white.png"
            alt="Ridgeline Digital Marketing"
            width={1032}
            height={166}
            priority
            className="h-auto w-[140px]"
          />
        </Link>
        <MobileMenu>
          <div className="flex flex-col gap-6">
            {workspace && <WorkspaceBadge workspace={workspace} />}
            <SideNav sections={sections} />
            <SignOut email={email} />
          </div>
        </MobileMenu>
      </header>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
