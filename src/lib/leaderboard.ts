import type { BowlingHistory, Player } from "../types/history";

type Totals = { games: number; pins: number; high: number };
type Standing = Player & Totals;
export type Board = {
  season: number | null;
  nights: number;
  club: Totals;
  players: Standing[];
};
export type Metric = "average" | "high" | "games" | "pins";

function totals(): Totals {
  return { games: 0, pins: 0, high: 0 };
}

function addScore(row: Totals, score: number) {
  row.games++;
  row.pins += score;
  row.high = Math.max(row.high, score);
}

// Project only the fields the leaderboard needs. Score IDs encode source cells.
export function buildBoards(history: BowlingHistory): Board[] {
  const names = new Map(history.players.map(p => [p.id, p.displayName]));
  const seasons = new Map(history.sessions.map(s => [s.id, s.season]));
  const scopes = [null, ...Array.from(new Set(seasons.values())).sort((a, b) => a - b)];
  return scopes.map(season => {
    const players = new Map<string, Standing>();
    const nights = new Set<string>();
    const club = totals();
    for (const { playerId, sessionId, score } of history.gameScores) {
      const displayName = names.get(playerId);
      if (!displayName || !seasons.has(sessionId) ||
          !Number.isInteger(score) || score < 0 || score > 300) {
        throw new Error("Invalid historical game");
      }
      if (season !== null && seasons.get(sessionId) !== season) continue;
      const row = players.get(playerId) ?? { id: playerId, displayName, ...totals() };
      addScore(row, score);
      players.set(playerId, row);
      nights.add(sessionId);
      addScore(club, score);
    }
    return { season, nights: nights.size, club, players: [...players.values()] };
  });
}

export function average(row: Totals) {
  return row.pins / row.games;
}

export function rankPlayers(board: Board, metric: Metric, minimum: number) {
  const value = (row: Standing) => metric === "average" ? average(row) : row[metric];
  const rows = board.players
    .filter(row => row.games >= minimum)
    .sort((a, b) => value(b) - value(a) || a.displayName.localeCompare(b.displayName));
  let rank = 0;
  return rows.map((row, index) => {
    if (!index || value(row) !== value(rows[index - 1])) rank = index + 1;
    return { ...row, rank };
  });
}
