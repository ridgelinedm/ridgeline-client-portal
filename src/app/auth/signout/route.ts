import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// POST-only so a prefetch or a stray link can't sign someone out.
export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
