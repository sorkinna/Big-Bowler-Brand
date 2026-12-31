import { historyProvider } from "@/lib/history.server";
import { buildBoards } from "@/lib/leaderboard";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const history = await historyProvider.load();
    if (history) return Response.json(buildBoards(history), { headers });
  } catch (error) {
    console.error("Could not load bowling history", error);
  }
  return Response.json({ error: "History unavailable" }, { status: 503, headers });
}
