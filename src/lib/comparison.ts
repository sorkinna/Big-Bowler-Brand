import type { BowlingHistory, GameScore } from "../types/history";

function mean(scores: number[]) {
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

// Input is ordered from oldest to newest, including unnumbered observations.
function statistics(id: string, games: GameScore[]) {
  const scores = games.map(g => g.score);
  const count = scores.length;
  const sorted = [...scores].sort((a, b) => a - b);
  const recent = scores.slice(-10);
  const total = scores.reduce((sum, score) => sum + score, 0);
  const squares = scores.reduce((sum, score) => sum + score * score, 0);
  return {
    id, games: count, nights: new Set(games.map(g => g.sessionId)).size,
    average: count ? total / count : null,
    high: sorted.at(-1) ?? null,
    median: count ? (sorted[Math.floor((count - 1) / 2)] + sorted[Math.floor(count / 2)]) / 2 : null,
    // Integer sums avoid order-dependent rounding when comparing tied variances.
    deviation: count ? Math.sqrt((count * squares - total ** 2) / (count ** 2)) : null,
    percent150: count ? scores.filter(s => s >= 150).length / count * 100 : null,
    games200: count ? scores.filter(s => s >= 200).length : null,
    recent: count ? mean(recent) : null,
    sample: recent.length,
  };
}

type Stats = ReturnType<typeof statistics>;
const ranked = ["average", "high", "median", "deviation", "percent150", "games200", "recent"] as const;

function leaders(rows: Stats[]) {
  return ranked.flatMap(metric => {
    const values = rows.map(row => row[metric]).filter(v => v !== null);
    if (values.length < 2) return [];
    const best = metric === "deviation" ? Math.min(...values) : Math.max(...values);
    return [{ metric, ids: rows.filter(row => row[metric] === best).map(row => row.id) }];
  });
}

function headToHead(ids: string[], games: GameScore[]) {
  // A second recording invalidates the entire slot for this player.
  const slots = new Map<string, Map<string, number | null>>();
  for (const game of games) {
    if (game.gameNumber === null) continue;
    const key = game.sessionId + ":" + game.gameNumber;
    const slot = slots.get(key) ?? new Map<string, number | null>();
    slot.set(game.playerId, slot.has(game.playerId) ? null : game.score);
    slots.set(key, slot);
  }

  const sides = ids.map(id => ({ id, wins: 0, total: 0, margin: 0 }));
  let count = 0, ties = 0, streak = 0;
  let last: string | null = null;
  for (const slot of slots.values()) {
    const a = slot.get(ids[0]);
    const b = slot.get(ids[1]);
    if (a == null || b == null) continue;
    count++;
    sides[0].total += a;
    sides[1].total += b;
    if (a === b) {
      ties++;
      last = null;
      streak = 0;
      continue;
    }
    const winner = sides[a > b ? 0 : 1];
    winner.wins++;
    winner.margin = Math.max(winner.margin, Math.abs(a - b));
    streak = last === winner.id ? streak + 1 : 1;
    last = winner.id;
  }
  return {
    count, ties, streak, last,
    sides: sides.map(({ id, wins, total, margin }) => ({
      id, wins, margin: margin || null,
      winPercent: count ? wins / count * 100 : null,
      average: count ? total / count : null,
    })),
  };
}

export function comparePlayers(history: BowlingHistory, query: URLSearchParams) {
  const ids = query.getAll("player");
  const selected = new Set(ids);
  const season = query.get("season");
  const shared = query.get("shared");
  if (ids.length < 2 || selected.size !== ids.length ||
      ids.some(id => !history.players.some(p => p.id === id)) ||
      query.getAll("season").length > 1 || query.getAll("shared").length > 1 ||
      (season && !history.sessions.some(s => String(s.season) === season)) ||
      (shared !== null && shared !== "0" && shared !== "1")) return null;

  const sessions = new Map(history.sessions.filter(s => !season || String(s.season) === season)
    .map(s => [s.id, s.date]));
  const games = history.gameScores.filter(g => selected.has(g.playerId) && sessions.has(g.sessionId));
  const attendance = new Map<string, Set<string>>();
  for (const game of games) {
    const present = attendance.get(game.sessionId) ?? new Set<string>();
    present.add(game.playerId);
    attendance.set(game.sessionId, present);
  }
  const eligible = games
    .filter(g => shared !== "1" || attendance.get(g.sessionId)?.size === selected.size)
    .sort((a, b) => sessions.get(a.sessionId)!.localeCompare(sessions.get(b.sessionId)!) ||
      a.sessionId.localeCompare(b.sessionId) || (a.gameNumber ?? 0) - (b.gameNumber ?? 0) ||
      a.id.localeCompare(b.id, "en", { numeric: true }));
  const rows = ids.map(id => statistics(id, eligible.filter(g => g.playerId === id)));
  return { rows, leaders: leaders(rows), matchup: ids.length === 2 ? headToHead(ids, eligible) : null };
}

export type Comparison = NonNullable<ReturnType<typeof comparePlayers>>;
