import "server-only";
import { loadSupabaseHistory } from "./supabase.server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { BowlingHistory } from "@/types/history";

export interface HistoryProvider {
  load(): Promise<BowlingHistory | null>;
}

const jsonProvider: HistoryProvider = {
  async load() {
    try {
      const path = join(process.cwd(), "data", "normalized", "history.json");
      return JSON.parse(await readFile(path, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  },
};

export const historyProvider: HistoryProvider = {
  async load() {
    switch (process.env.BBB_HISTORY_PROVIDER ?? "json") {
      case "json": return jsonProvider.load();
      case "supabase": return loadSupabaseHistory();
      default: throw new Error("Unknown BBB_HISTORY_PROVIDER");
    }
  },
};
