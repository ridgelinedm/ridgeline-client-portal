import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAgencyAdminRequest } from "@/lib/auth/admin";

// People with access to a client's hub (Client settings → People). Agency
// admins only. Adds and removes role "client" memberships; agency admins'
// own memberships are never touched here.
//
//   POST   { workspace_id, email }            invite (new) or add (existing user)
//   PATCH  { workspace_id, user_id }          email a sign-in link
//   DELETE ?workspace_id=…&user_id=…          remove a client's access

type Admin = ReturnType<typeof createAdminClient>;

async function findUserByEmail(admin: Admin, email: string) {
  const target = email.toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < 1000) return null;
  }
  return null;
}

async function workspaceExists(admin: Admin, id: string) {
  const { data } = await admin.from("workspaces").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

const Invite = z.object({ workspace_id: z.string().uuid(), email: z.string().trim().toLowerCase().email("Enter a valid email address") });
const Link = z.object({ workspace_id: z.string().uuid(), user_id: z.string().uuid() });

export async function POST(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Invite.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const { workspace_id, email } = parsed.data;
  const admin = createAdminClient();
  if (!(await workspaceExists(admin, workspace_id))) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  let user = await findUserByEmail(admin, email);
  let invited = false;
  if (!user) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email);
    if (error || !data?.user) return NextResponse.json({ error: error?.message ?? "The invite couldn't be sent" }, { status: 502 });
    user = data.user;
    invited = true;
  }

  const { data: existing } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (existing) return NextResponse.json({ error: "That person already has access to this client." }, { status: 409 });

  const { error } = await admin.from("workspace_members").insert({ workspace_id, user_id: user.id, role: "client" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, invited });
}

export async function PATCH(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = Link.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const admin = createAdminClient();
  const { data: member } = await admin
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", parsed.data.workspace_id)
    .eq("user_id", parsed.data.user_id)
    .eq("role", "client")
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: u } = await admin.auth.admin.getUserById(parsed.data.user_id);
  if (!u.user?.email) return NextResponse.json({ error: "That person has no email address" }, { status: 400 });

  // Same email the sign-in page sends (the Magic Link template), so it works
  // for people who never finished their invite too.
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await anon.auth.signInWithOtp({ email: u.user.email, options: { shouldCreateUser: false } });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!(await isAgencyAdminRequest(request))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const parsed = Link.safeParse({ workspace_id: sp.get("workspace_id"), user_id: sp.get("user_id") });
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("workspace_members")
    .delete()
    .eq("workspace_id", parsed.data.workspace_id)
    .eq("user_id", parsed.data.user_id)
    .eq("role", "client")
    .select("user_id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
