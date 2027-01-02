import type { BowlingHistory } from "../types/history";

export type TrendKind = "seasons" | "nights" | "games" | "rolling" | "best";
export type TrendPoint = {
  // The axis key is a season number or an ISO session date.
  key: string;
  value: number;
  games?: number;
  season?: number;
  gameNumber?: number | null;
  carriedFrom?: string;
};
type Series = { id: string; points: TrendPoint[] };
export type TrendData = { axis: string[]; series: Series[] };

export function buildTrends(history: BowlingHistory, query: URLSearchParams): TrendData | null {
  const ids = query.getAll("player");
  const kind = query.get("chart") ?? "seasons";
  const season = query.get("season");
  const windowSize = query.get("window") ?? "10";
  const sessions = [...history.sessions].sort((a, b) => a.date.localeCompare(b.date));
  const seasons = [...new Set(sessions.map(s => String(s.season)))];
  if (!ids.length || new Set(ids).size !== ids.length ||
      ids.some(id => !history.players.some(p => p.id === id)) ||
      !["seasons", "nights", "games", "rolling", "best"].includes(kind) ||
      ["season", "chart", "window"].some(k => query.getAll(k).length > 1) ||
      (season && !seasons.includes(season)) || !["5", "10", "20"].includes(windowSize)) {
    return null;
  }

  const dates = new Map(sessions.map(s => [s.id, s]));
  const selected = kind === "seasons" || !season ? sessions :
    sessions.filter(s => String(s.season) === season);
  const axis = kind === "seasons" ? seasons : [...new Set(selected.map(s => s.date))];
  const size = Number(windowSize);
  const series = ids.map(id => {
    const points: TrendPoint[] = [];
    const games = history.gameScores.filter(g => g.playerId === id).map(g => {
      const session = dates.get(g.sessionId);
      if (!session) throw new Error("Unknown historical session");
      return { ...g, date: session.date, season: String(session.season) };
    }).sort((a, b) => a.date.localeCompare(b.date) ||
      (a.gameNumber ?? 0) - (b.gameNumber ?? 0) || a.id.localeCompare(b.id, "en", { numeric: true }));

    if (kind === "seasons" || kind === "nights") {
      const groups = kind === "seasons"
        ? seasons.map(key => ({ key, season: undefined, scores: games.filter(g => g.season === key) }))
        : selected.map(s => ({ key: s.date, season: s.season, scores: games.filter(g => g.sessionId === s.id) }));
      for (const { key, season, scores } of groups) {
        if (scores.length) points.push({
          key, games: scores.length,
          ...(season !== undefined && { season }),
          value: scores.reduce((sum, g) => sum + g.score, 0) / scores.length,
        });
      }
      return { id, points };
    }

    const scoped = games.filter(g => !season || g.season === season);
    if (kind === "best") {
      // Anchor the entering record at the left edge, retaining its real date.
      let best = -1;
      let prior;
      for (const game of games) {
        if (game.date >= axis[0]) break;
        if (game.score > best) {
          best = game.score;
          prior = game;
        }
      }
      if (prior) points.push({ key: axis[0], value: best, carriedFrom: prior.date, gameNumber: prior.gameNumber });
      for (const game of scoped) {
        if (game.score <= best) continue;
        best = game.score;
        points.push({ key: game.date, value: best, gameNumber: game.gameNumber });
      }
    } else {
      let sum = 0;
      scoped.forEach(({ date, score, gameNumber }, index) => {
        sum += score;
        if (index >= size) sum -= scoped[index - size].score;
        if (kind === "rolling" && index + 1 < size) return;
        points.push({ key: date, value: kind === "rolling" ? sum / size : score, gameNumber });
      });
    }
    return { id, points };
  });
  return { axis, series };
}
