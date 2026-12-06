"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailCheck, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LanguagePicker } from "@/components/ui/language-picker";
import { getStoredLanguage, requestTourOnLogin, storeLanguage, type AppLanguage } from "@/lib/i18n/languages";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [language, setLanguage] = React.useState<AppLanguage>(() => getStoredLanguage() ?? "en");
  const [loading, setLoading] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [verificationSent, setVerificationSent] = React.useState(false);
  const [resendNotice, setResendNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseBrowserConfigured()) {
      setError("Supabase is not configured. Check .env.local.");
      return;
    }
    setLoading(true);
    setError(null);
    setResendNotice(null);
    try {
      const supabase = createClient();
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=/`;
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, preferred_language: language },
          emailRedirectTo,
        },
      });
      if (signUpErr) throw signUpErr;
      storeLanguage(language);
      requestTourOnLogin();
      if (data.session) {
        router.push("/");
        router.refresh();
      } else {
        setVerificationSent(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (!isSupabaseBrowserConfigured() || !email) return;
    setResending(true);
    setError(null);
    setResendNotice(null);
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
      setResendNotice(`A fresh verification email has been dispatched to ${email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to resend verification email");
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
          <CardTitle className="text-xl">
            {verificationSent ? "Verify your email address" : "Create your account"}
          </CardTitle>
          <CardDescription>
            {verificationSent
              ? "Official workspace activation required"
              : "Launch an isolated workspace for your restaurant team."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {verificationSent ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#2ecc71]/35 bg-[#2ecc71]/15 text-[#2ecc71]">
                <MailCheck className="h-6 w-6" />
              </div>
              <div className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                <p>
                  We have sent an official verification email to{" "}
                  <strong className="text-white">{email}</strong>.
                </p>
                <p>
                  Please open the message from TrayTrack and select{" "}
                  <strong>Verify Email Address</strong> to activate your restaurant workspace.
                  Check your spam or promotions folder if it does not arrive within two minutes.
                </p>
              </div>
              {resendNotice && (
                <p className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/12 p-2.5 text-xs text-[#86efac]">
                  {resendNotice}
                </p>
              )}
              {error && <p className="text-xs text-red-400">{error}</p>}
              <div className="space-y-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleResend}
                  disabled={resending}
                  className="w-full"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                  {resending ? "Sending..." : "Resend Verification Email"}
                </Button>
                <Link href="/login" className="block">
                  <Button variant="ghost" className="w-full">
                    Proceed to Sign In
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <Input
                  required
                  placeholder="Alex Rivera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Work Email
                </label>
                <Input
                  type="email"
                  required
                  placeholder="owner@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Password (min 8 characters)
                </label>
                <Input
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <LanguagePicker value={language} onChange={setLanguage} />
              {error && <p className="text-xs text-red-400">{error}</p>}
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Creating account..." : "Create Account"}
              </Button>
            </form>
          )}
          <p className="mt-5 text-center text-xs text-slate-400">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-[#2ecc71] hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
