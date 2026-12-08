"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LanguagePicker } from "@/components/ui/language-picker";
import { getStoredLanguage, requestTourOnLogin, storeLanguage, type AppLanguage } from "@/lib/i18n/languages";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";

// Demo account shown on the login screen. Set these in .env.local / Vercel env (not committed to git).
const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL || "";
const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD || "";

export default function LoginPage() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [language, setLanguage] = React.useState<AppLanguage | null>(() => getStoredLanguage());
  const [loading, setLoading] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [needsVerification, setNeedsVerification] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("verified") === "1"
      ? "Your email address has been verified. Sign in to access your workspace."
      : null;
  });
  const [error, setError] = React.useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("error") ===
      "auth_callback_failed"
      ? "The verification or recovery link is invalid or has expired. Request a new one below."
      : null;
  });
  const configured = isSupabaseBrowserConfigured();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) {
      setError("Supabase environment variables are not configured yet.");
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    setNeedsVerification(false);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authErr) throw authErr;
      requestTourOnLogin();
      // Picked a guide language on this screen: save it to the account too
      if (language) {
        storeLanguage(language);
        await supabase.auth.updateUser({ data: { preferred_language: language } }).catch(() => undefined);
      }
      const requested =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("next")
          : null;
      // Only allow same-site relative paths (blocks //evil.com open redirects)
      const safeNext =
        requested && requested.startsWith("/") && !requested.startsWith("//") ? requested : "/";
      // Full page load: the app re-reads the new session once, so it never looks signed-out
      // after a successful sign-in (that made people sign in twice).
      window.location.replace(safeNext);
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign in failed";
      setError(msg);
      if (/not confirmed|confirm your email/i.test(msg)) {
        setNeedsVerification(true);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    if (!configured || !email) return;
    setResending(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/`,
        },
      });
      if (resendErr) throw resendErr;
      setNotice(`Verification link re-sent to ${email}. Please check your inbox.`);
      setNeedsVerification(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resend verification email");
    } finally {
      setResending(false);
    }
  }

  return (
    <div
      className="relative flex min-h-screen items-center justify-center bg-[#080c0a] bg-cover bg-center px-4 py-12"
      style={{ backgroundImage: "url('/images/login-wallpaper.jpg')" }}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[#070b09]/80 backdrop-blur-[4px]"
        aria-hidden="true"
      />
      <Card className="relative z-10 w-full max-w-md border-white/15 bg-[#0c1410]/90 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.7)]">
        <CardHeader className="space-y-2 text-center items-center">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo className="h-9 w-9" />
            <span className="text-lg font-bold text-white">
              Tray<span className="text-[#2ecc71]">Track</span>
            </span>
          </Link>
          <CardTitle className="text-xl">Sign in to your kitchen</CardTitle>
          <CardDescription>Smarter Meals. Less Waste.</CardDescription>
        </CardHeader>
        <CardContent>
          {!configured && (
            <div className="mb-4 rounded-xl border border-amber-400/35 bg-amber-500/12 p-3 text-xs text-amber-200">
              Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
            </div>
          )}
          {notice && (
            <div className="mb-4 rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/12 p-3 text-xs text-[#86efac]">
              {notice}
            </div>
          )}
          {DEMO_EMAIL && DEMO_PASSWORD && (
            <div className="mb-4 rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/[0.07] p-3 text-xs">
              <div className="mb-1.5 font-semibold text-[#86efac]">Demo credentials</div>
              <div className="space-y-0.5 text-slate-300">
                <div>
                  Email: <span className="select-all font-mono text-white">{DEMO_EMAIL}</span>
                </div>
                <div>
                  Password: <span className="select-all font-mono text-white">{DEMO_PASSWORD}</span>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 w-full"
                onClick={() => {
                  setEmail(DEMO_EMAIL);
                  setPassword(DEMO_PASSWORD);
                }}
              >
                Use demo account
              </Button>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Work Email
              </label>
              <Input
                type="email"
                required
                placeholder="chef@restaurant.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">Password</label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-[#2ecc71] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <LanguagePicker
              value={language ?? "en"}
              onChange={setLanguage}
              hint="Tray will speak and give the tour in this language."
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            {needsVerification && email && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResendVerification}
                disabled={resending}
                className="w-full"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                {resending ? "Sending verification..." : "Resend Verification Email"}
              </Button>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>
          <p className="mt-5 text-center text-xs text-slate-400">
            New to TrayTrack?{" "}
            <Link href="/register" className="font-medium text-[#2ecc71] hover:underline">
              Create restaurant account
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
