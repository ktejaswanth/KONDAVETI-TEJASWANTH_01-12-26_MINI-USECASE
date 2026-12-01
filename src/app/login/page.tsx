"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const configured = isSupabaseBrowserConfigured();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) {
      setError("Supabase environment variables are not configured yet.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authErr) throw authErr;
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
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
          <CardTitle className="text-xl">Sign in to your kitchen</CardTitle>
          <CardDescription>Smarter Meals. Less Waste.</CardDescription>
        </CardHeader>
        <CardContent>
          {!configured && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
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
                <label className="text-xs font-medium text-slate-700">Password</label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-emerald-700 hover:underline"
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
            {error && <p className="text-xs text-red-600">{error}</p>}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>
          <p className="mt-5 text-center text-xs text-slate-500">
            New to TrayTrack?{" "}
            <Link href="/register" className="font-medium text-[#0f3d2e] hover:underline">
              Create restaurant account
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
