import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { BowlingHistory } from "@/types/history";

export function createBbbServiceClient() {
  const url = process.env.BBB_SUPABASE_URL;
  const key = process.env.BBB_SUPABASE_SECRET_KEY;
  if (!url || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
      !key?.startsWith("sb_secret_")) {
    throw new Error("Invalid BBB Supabase server configuration");
  }
  return createClient(url, key, {
    db: { schema: "bbb" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function loadSupabaseHistory(): Promise<BowlingHistory> {
  // One statement snapshot, including when a game publication commits mid-read.
  const { data, error } = await createBbbServiceClient().rpc("history_snapshot");
  if (error || !Array.isArray(data?.players) || !Array.isArray(data?.sessions) ||
      !Array.isArray(data?.gameScores)) throw new Error("BBB history snapshot unavailable");
  return data;
}

// This client never carries a browser session. Only call with a verified Auth ID.
export async function findAccount(userId: string) {
  const { data, error } = await createBbbServiceClient().from("accounts")
    .select("role,player_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("BBB account lookup unavailable");
  return data;
}
