import Image from "next/image";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

export default async function LoginPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await props.searchParams;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-oxford px-4 py-12">
      <Image
        src="/brand/ridgeline-logo-white.png"
        alt="Ridgeline Digital Marketing"
        width={1032}
        height={166}
        priority
        className="h-auto w-[220px]"
      />
      <div className="mt-8 w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl shadow-black/20">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rust">Client Hub</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-oxford">Sign in</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-500">
          Enter the email address on your Ridgeline account and you’ll get a link to sign in.
        </p>
        {error === "auth" && (
          <p role="alert" className="mt-4 rounded-lg bg-rust-50 p-3 text-sm text-rust">
            That sign-in link didn’t work. It may have expired or already been used, so request a
            new one below.
          </p>
        )}
        <LoginForm />
      </div>
      <p className="mt-6 text-xs text-ash/70">
        <a href="https://www.ridgelinedigitalmarketing.com" className="hover:text-white">
          ridgelinedigitalmarketing.com
        </a>
      </p>
    </div>
  );
}
