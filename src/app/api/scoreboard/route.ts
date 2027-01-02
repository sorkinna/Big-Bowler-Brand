import { historyProvider } from "@/lib/history.server";
import { buildTrends } from "@/lib/trends";
import { comparePlayers } from "@/lib/comparison";
import { buildBoards } from "@/lib/leaderboard";
import { gameHistory, bowlingNights } from "@/lib/history-views";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const history = await historyProvider.load();
    if (history) {
      const query = new URL(request.url).searchParams;
      switch (query.get("view")) {
        case "trends": {
          const trends = buildTrends(history, query);
          return trends
            ? Response.json(trends, { headers })
            : Response.json({ error: "Invalid trend filters" }, { headers, status: 400 });
        }
        case "compare": {
          const comparison = comparePlayers(history, query);
          return comparison
            ? Response.json(comparison, { headers })
            : Response.json({ error: "Invalid comparison filters" }, { headers, status: 400 });
        }
        case "games": return Response.json(gameHistory(history, query), { headers });
        case "nights": return Response.json(bowlingNights(history, query), { headers });
        default: return Response.json(buildBoards(history), { headers });
      }
    }
  } catch (error) {
    console.error("Could not load bowling history", error);
  }
  return Response.json({ error: "History unavailable" }, { status: 503, headers });
}
