"use client";

import { useState, type FormEvent } from "react";
import { Alert, buttonStyles, inputStyles, labelStyles, Spinner } from "@/components/resume/ui";
import { errorMessage, request } from "@/lib/client/request";

function safeNext(): string {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request("/api/auth/login", { method: "POST", body: { username, password } });
      window.location.href = safeNext();
    } catch (err) {
      setError(errorMessage(err, "Could not sign in. Please try again."));
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4" />
          </svg>
        </span>
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Resume Optimizer</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Sign in to your profile</p>
        </div>
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="login-username" className={labelStyles}>
            Username
          </label>
          <input
            id="login-username"
            name="username"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={inputStyles}
            disabled={busy}
          />
        </div>
        <div>
          <label htmlFor="login-password" className={labelStyles}>
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputStyles}
            disabled={busy}
          />
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}

        <button type="submit" disabled={busy || !username || !password} className={`${buttonStyles.primary} w-full`}>
          {busy ? (
            <>
              <Spinner /> Signing in…
            </>
          ) : (
            "Sign in"
          )}
        </button>
      </form>
    </div>
  );
}
