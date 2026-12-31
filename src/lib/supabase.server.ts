import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { BowlingHistory } from "@/types/history";

function createHistoryClient() {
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
  const client = createHistoryClient();

  async function read<T>(table: "players" | "bowling_sessions" | "game_scores", fields: string) {
    const rows: T[] = [];
    // Use the actual page length, even when the shared project's row cap is lower.
    for (;;) {
      const { data, error } = await client.from(table).select(fields)
        .order("id").range(rows.length, rows.length + 499);
      if (error) throw new Error(`Cannot read bbb.${table} (${error.code})`);
      if (!data.length) return rows;
      rows.push(...(data as unknown as T[]));
    }
  }

  const [players, sessions, gameScores] = await Promise.all([
    read<BowlingHistory["players"][number]>("players", "id,displayName:display_name"),
    read<BowlingHistory["sessions"][number]>("bowling_sessions", "id,season:season_id,date:session_date"),
    read<BowlingHistory["gameScores"][number]>("game_scores",
      "id,playerId:player_id,sessionId:session_id,gameNumber:game_number,score,worksheet,cell"),
  ]);
  return { players, sessions, gameScores };
}
