"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3, FileSignature, FolderOpen, MapPin, Receipt, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

// First-visit welcome on a client's Overview. Closing it is remembered on the
// person's own account (user_metadata.hub_welcome_dismissed), so it stays
// closed on every device. Admins only see it as a preview (?welcome=1).

export type WelcomeProps = {
  slug: string;
  clientName: string;
  hasLocal: boolean;
  canUpload: boolean;
  preview: boolean;
};

export function Welcome({ slug, clientName, hasLocal, canUpload, preview }: WelcomeProps) {
  const [open, setOpen] = useState(true);
  if (!open) return null;

  async function close() {
    setOpen(false);
    if (preview) return;
    await createClient()
      .auth.updateUser({ data: { hub_welcome_dismissed: new Date().toISOString() } })
      .catch(() => null);
  }

  const tiles = [
    {
      href: `/${slug}/reporting`,
      icon: BarChart3,
      title: "Reporting",
      text: "How people find you on Google: searches, clicks, and visits, updated every day, with a printable monthly report.",
    },
    ...(hasLocal
      ? [
          {
            href: `/${slug}/local`,
            icon: MapPin,
            title: "Local",
            text: "Where you show up on Google Maps across your area, and who ranks around you.",
          },
        ]
      : []),
    {
      href: `/${slug}/files`,
      icon: FolderOpen,
      title: "Files",
      text: canUpload ? "Reports and files I share with you. You can upload files for me there too." : "Reports and files I share with you.",
    },
    {
      href: `/${slug}/agreements`,
      icon: FileSignature,
      title: "Proposals & Agreements",
      text: "Read proposals and agreements, and accept them when you're ready.",
    },
    {
      href: `/${slug}/billing`,
      icon: Receipt,
      title: "Billing",
      text: "Your invoices and payments, with a copy of each invoice.",
    },
  ];

  return (
    <section aria-labelledby="welcome-heading" className="relative mt-6 rounded-2xl border border-ash/60 bg-white p-5 sm:p-6">
      {preview && (
        <p className="mb-3 mr-8 inline-block rounded-full bg-[#F3EBD3] px-2.5 py-0.5 text-xs font-medium text-[#6B5418]">
          Preview: clients see this the first time they sign in, until they close it
        </p>
      )}
      <button
        type="button"
        onClick={close}
        aria-label="Close the welcome"
        className="absolute right-3 top-3 rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-oxford"
      >
        <X className="size-4" aria-hidden />
      </button>
      <h2 id="welcome-heading" className="pr-8 text-lg font-semibold text-oxford">
        Welcome to your Client Hub, {clientName}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-zinc-600">
        This page is your summary. Here&apos;s what else you&apos;ll find in the menu.
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              className="flex h-full gap-3 rounded-xl border border-ash/60 p-3 hover:border-oxford/50 focus-visible:border-oxford"
            >
              <t.icon className="mt-0.5 size-5 shrink-0 text-rust" aria-hidden />
              <span>
                <span className="block text-sm font-medium text-oxford">{t.title}</span>
                <span className="block text-xs text-zinc-500">{t.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" onClick={close} className="mt-4 text-sm font-medium text-rust hover:underline">
        Got it
      </button>
    </section>
  );
}
