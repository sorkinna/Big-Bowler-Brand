import type { NextRequest } from "next/server";
import { createAuth } from "@/lib/auth.server";

export async function GET(request: NextRequest) {
  const auth = createAuth(request);
  try {
    const { signedIn, account } = await auth.viewer();
    return auth.reply({ signedIn, role: account?.role ?? "visitor" });
  } catch {
    return auth.reply({ error: "Account unavailable" }, 503);
  }
}

export async function POST(request: NextRequest) {
  const auth = createAuth(request);
  const origin = request.headers.get("origin");
  // Next may normalize the internal URL to a loopback address. Use the
  // browser-facing Host and require HTTPS on production deployments.
  const host = request.headers.get("host");
  const protocol = process.env.NODE_ENV === "production" ? "https:" : request.nextUrl.protocol;
  if (!host || origin !== `${protocol}//${host}` ||
      request.headers.get("content-type") !== "application/json") {
    return auth.reply({ error: "Invalid request" }, 403);
  }
  const body = await request.json().catch(() => null);
  try {
    if (body?.action === "logout") {
      await auth.logout();
      return auth.reply({ ok: true });
    }
    if (body?.action !== "login" || typeof body.email !== "string" ||
        !body.email.trim() || body.email.length > 320 ||
        typeof body.password !== "string" || !body.password || body.password.length > 1024) {
      return auth.reply({ error: "Invalid credentials" }, 400);
    }
    return await auth.login(body.email.trim(), body.password)
      ? auth.reply({ ok: true })
      : auth.reply({ error: "Sign-in failed" }, 401);
  } catch {
    return auth.reply({ error: "Authentication unavailable" }, 503);
  }
}
