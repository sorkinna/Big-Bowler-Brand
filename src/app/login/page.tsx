"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type Status = "loading" | "guest" | "visitor" | "member" | "administrator" | "unavailable";

async function readStatus(): Promise<Status> {
  try {
    const response = await fetch("/api/auth", { cache: "no-store" });
    if (response.ok) {
      const { signedIn, role } = await response.json();
      return signedIn ? role : "guest";
    }
  } catch {
    // Leave logout available even when account verification fails.
  }
  return "unavailable";
}

export default function Login() {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    readStatus().then(value => { if (active) setStatus(value); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const login = status === "guest";
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(login
          ? { action: "login", email: form.get("email"), password: form.get("password") }
          : { action: "logout" }),
      });
      if (login && response.status === 401) {
        setMessage("Sign-in failed. Check your email and password.");
        return;
      }
      if (!response.ok) throw new Error();
      setStatus(login ? await readStatus() : "guest");
    } catch {
      setMessage(login ? "Sign-in unavailable. Try again later." : "Sign-out unconfirmed. Reload and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="h-dvh overflow-y-auto bg-[#081837] px-5 py-16 text-cream">
      <div className="mx-auto max-w-sm">
        <p className="font-mono text-sm uppercase tracking-widest text-[#e4b568]">Big Bowler Brand</p>
        <h1 className="mt-2 mb-6 text-3xl font-bold">Club access</h1>
        {status === "loading" ? <p role="status">Checking session…</p> : (
          <form method="post" onSubmit={submit} className="grid gap-4 font-sans">
            {status === "guest" ? (
              <>
                <label>Email
                  <input className="mt-1 block min-h-11 w-full rounded border px-3"
                    name="email" type="email" required autoComplete="username" maxLength={320} />
                </label>
                <label>Password
                  <input className="mt-1 block min-h-11 w-full rounded border px-3"
                    name="password" type="password" required autoComplete="current-password" maxLength={1024} />
                </label>
              </>
            ) : <p>{status === "unavailable" ? "Account unavailable." : `Signed in · BBB ${status}`}</p>}
            {message && <p role="alert">{message}</p>}
            <button disabled={busy} className="min-h-11 rounded bg-cream font-semibold text-[#081837] disabled:opacity-60">
              {busy ? "Please wait…" : status === "guest" ? "Sign in" : "Sign out"}
            </button>
          </form>
        )}
        <Link href="/" className="mt-6 inline-block py-3 underline">Back to the alley</Link>
      </div>
    </main>
  );
}
