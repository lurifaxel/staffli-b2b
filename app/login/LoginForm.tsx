"use client";

import { useState } from "react";

import { getSupabaseBrowserClient } from "@/app/lib/supabaseClient";

type LoginFormProps = {
  reason?: string;
};

const reasonCopy: Record<string, string> = {
  unauthorized: "Your account is not approved to access this app.",
  oauth_error: "We couldn't complete sign-in. Please try again.",
  missing_code: "We couldn't complete sign-in. Please try again.",
};

export default function LoginForm({ reason }: LoginFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
    }
  };

  const reasonMessage = reason ? reasonCopy[reason] : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-6 px-6">
        <div className="w-full rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="space-y-2 text-center">
            <h1 className="text-xl font-semibold">Staffli B2B</h1>
            <p className="text-sm text-slate-500">
              Sign in with your approved Google account.
            </p>
          </div>
          <div className="mt-6 space-y-3">
            {reasonMessage ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                {reasonMessage}
              </p>
            ) : null}
            {errorMessage ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {errorMessage}
              </p>
            ) : null}
            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isLoading ? "Redirecting..." : "Continue with Google"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
