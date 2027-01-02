import "server-only";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { findAccount } from "./supabase.server";

type Account = { userId: string; role: "administrator" | "member"; playerId: string | null };
type Viewer = { signedIn: boolean; account: Account | null };

const secure = process.env.NODE_ENV === "production";
const name = secure ? "__Host-bbb-auth" : "bbb-auth";
const options = { path: "/", httpOnly: true, sameSite: "lax" as const, secure };

// One instance per Route Handler request. Always return through reply so
// refreshed cookies survive both successful requests and access denials.
export function createAuth(request: NextRequest) {
  const response = new NextResponse();
  const reply = (body: unknown, status = 200) => {
    const result = NextResponse.json(body, { status, headers: {
      "Cache-Control": "private, no-store", "Vary": "Cookie",
    } });
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    return result;
  };

  function client() {
    const url = process.env.BBB_SUPABASE_URL;
    const key = process.env.BBB_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
        !key?.startsWith("sb_publishable_")) throw new Error("Auth unavailable");
    return createServerClient(url, key, {
      cookieOptions: { name, ...options },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: updates => {
          for (const { name, value, options } of updates) response.cookies.set(name, value, options);
        },
      },
    });
  }

  const session = request.cookies.getAll().filter(c => c.name === name ||
    (c.name.startsWith(name + ".") && /^\d+$/.test(c.name.slice(name.length + 1))));

  async function viewer(): Promise<Viewer> {
    if (!session.length) return { signedIn: false, account: null };
    const { data: { user }, error } = await client().auth.getUser();
    if (error || !user || user.is_anonymous) {
      if (error && (!error.status || error.status >= 500 || error.status === 429)) {
        throw new Error("Identity verification unavailable");
      }
      clear();
      return { signedIn: false, account: null };
    }
    const row = await findAccount(user.id);
    if (!row) return { signedIn: true, account: null };
    if (row.role !== "member" && row.role !== "administrator") throw new Error("Invalid BBB role");
    return { signedIn: true, account: { userId: user.id, role: row.role, playerId: row.player_id } };
  }

  function clear() {
    for (const cookie of [...session, ...response.cookies.getAll()]) {
      response.cookies.set(cookie.name, "", { ...options, maxAge: 0 });
    }
  }

  async function login(email: string, password: string) {
    const { error } = await client().auth.signInWithPassword({ email, password });
    return !error;
  }

  async function logout() {
    try {
      if (session.length) {
        const { error } = await client().auth.signOut({ scope: "local" });
        if (error) throw new Error("Logout unavailable");
      }
    } finally {
      clear();
    }
  }

  async function authorize(permission: "member" | "administrator") {
    const { signedIn, account } = await viewer();
    if (!signedIn) return reply({ error: "Sign in required" }, 401);
    if (!account || (permission === "administrator" && account.role !== permission)) {
      return reply({ error: "Access denied" }, 403);
    }
    return account;
  }

  return { viewer, authorize, reply, login, logout };
}

// Server-verified membership and state. SQL checks both again under lock.
export function canKeepScore(account: Account | null, night: {
  state: "setup" | "in_progress" | "cancelled" | "finalized";
}) {
  return !!account && night.state === "in_progress";
}
