import { NextResponse } from "next/server";
import { isAgencyAdminRequest } from "@/lib/auth/admin";
import { agencyNotifyEmails, emailLayout, hubUrl, sendEmailResult } from "@/lib/agreements";

// Admin-only: sends one test email to the agency's own notify addresses
// (HUB_NOTIFY_EMAIL, or the agency admins), never to clients, to confirm the
// Resend key and sender work.
export async function POST(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const to = await agencyNotifyEmails();
  const link = hubUrl(request, "/admin/agreements");
  const result = await sendEmailResult(
    to,
    "Client Hub test email",
    emailLayout(
      "Agreement emails are working",
      ["This is a test from the Client Hub. Proposals and agreements will send their notices from this address."],
      { label: "Open Agreements", href: link },
    ),
    `Agreement emails are working. This is a test from the Client Hub: ${link}`,
  );
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
  return NextResponse.json({ ok: true, sentTo: to.length });
}
