import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const ALLOWED: EmailOtpType[] = ["email", "magiclink", "invite", "signup", "recovery"];

// Email-link sign-in using a token hash (the Supabase SSR pattern). The Hub's
// email templates (supabase/templates/*.html) link here, which works on any
// device or browser. /auth/callback stays for the PKCE `?code=` flow that the
// default templates use.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next");
  // Only follow same-site relative paths.
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  if (tokenHash && type && ALLOWED.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${dest}`);
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
