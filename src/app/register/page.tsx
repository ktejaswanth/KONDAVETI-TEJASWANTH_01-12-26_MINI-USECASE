"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailCheck, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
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
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=/dashboard`;
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo,
        },
      });
      if (signUpErr) throw signUpErr;
      if (data.session) {
        router.push("/dashboard");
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
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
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
      className="relative flex min-h-screen items-center justify-center bg-[#0f3d2e] bg-cover bg-center px-4 py-12"
      style={{ backgroundImage: "url('/images/login-wallpaper.jpg')" }}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[#082219]/45 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <Card className="relative z-10 w-full max-w-md border-white/40 bg-white/95 backdrop-blur-md shadow-2xl">
        <CardHeader className="space-y-2 text-center items-center">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo className="h-9 w-9" />
            <span className="text-lg font-bold text-[#0f3d2e]">TrayTrack</span>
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
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#0f3d2e]">
                <MailCheck className="h-6 w-6" />
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <p>
                  We have sent an official verification email to{" "}
                  <strong className="text-slate-900">{email}</strong>.
                </p>
                <p>
                  Please open the message from TrayTrack and select{" "}
                  <strong>Verify Email Address</strong> to activate your restaurant workspace.
                  Check your spam or promotions folder if it does not arrive within two minutes.
                </p>
              </div>
              {resendNotice && (
                <p className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800">
                  {resendNotice}
                </p>
              )}
              {error && <p className="text-xs text-red-600">{error}</p>}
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
                <label className="mb-1 block text-xs font-medium text-slate-700">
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
                <label className="mb-1 block text-xs font-medium text-slate-700">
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
                <label className="mb-1 block text-xs font-medium text-slate-700">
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
              {error && <p className="text-xs text-red-600">{error}</p>}
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Creating account..." : "Create Account"}
              </Button>
            </form>
          )}
          <p className="mt-5 text-center text-xs text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-[#0f3d2e] hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
