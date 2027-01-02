import type { BowlingHistory } from "../types/history";

function seasons(history: BowlingHistory) {
  return [...new Set(history.sessions.map(s => s.season))].sort((a, b) => b - a);
}

function summarize(scores: number[]) {
  const total = scores.reduce((sum, score) => sum + score, 0);
  return {
    games: scores.length,
    total,
    average: scores.length ? total / scores.length : null,
    high: scores.length ? Math.max(...scores) : null,
  };
}

export function gameHistory(history: BowlingHistory, query: URLSearchParams) {
  const players = history.players.map(({ id, displayName }) => ({ id, displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const names = new Map(players.map(p => [p.id, p.displayName]));
  const selected = new Set(query.getAll("player"));
  const start = query.get("start");
  const end = query.get("end");
  const season = Number(query.get("season"));
  const sessions = new Map(history.sessions.filter(s =>
    (!season || s.season === season) && (!start || s.date >= start) && (!end || s.date <= end)
  ).map(s => [s.id, s]));

  const rows = history.gameScores.flatMap(({ playerId, sessionId, score, gameNumber, id }) => {
    const session = sessions.get(sessionId);
    if (!session || (selected.size && !selected.has(playerId))) return [];
    return [{ id, date: session.date, season: session.season, player: names.get(playerId)!, score, gameNumber }];
  });
  const sort = query.get("sort");
  const direction = query.get("direction") === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    const byName = a.player.localeCompare(b.player);
    const primary = sort === "player" ? byName : sort === "score" ? a.score - b.score : byDate;
    // The private source ID makes equal records stable across providers and pages.
    return direction * primary || -byDate || byName ||
      (a.gameNumber ?? Infinity) - (b.gameNumber ?? Infinity) || a.id.localeCompare(b.id);
  });
  const pages = Math.max(1, Math.ceil(rows.length / 25));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(query.get("page"))) || 1));
  return {
    players, seasons: seasons(history), page, pages,
    summary: summarize(rows.map(r => r.score)),
    rows: rows.slice((page - 1) * 25, page * 25).map(({ date, season, player, score, gameNumber }) =>
      ({ date, season, player, score, gameNumber })),
  };
}

export function bowlingNights(history: BowlingHistory, query: URLSearchParams) {
  const season = Number(query.get("season"));
  const sessions = history.sessions
    .filter(s => !season || s.season === season)
    .map(({ date, season, id }) => ({ date, season, id }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.season - a.season);
  const session = sessions.find(s => s.id === query.get("session")) ?? sessions[0];
  const scores = history.gameScores.filter(g => g.sessionId === session?.id);
  const columns = [...new Set(scores.map(g => g.gameNumber))]
    .sort((a, b) => (a ?? Infinity) - (b ?? Infinity));

  const rows = history.players.flatMap(({ id, displayName }) => {
    const games = scores.filter(g => g.playerId === id);
    if (!games.length) return [];
    const total = games.reduce((sum, g) => sum + g.score, 0);
    // Keep every observation, even repeated values in an unnumbered game.
    const cells = columns.map(n => games.filter(g => g.gameNumber === n)
      .sort((a, b) => a.id.localeCompare(b.id)).map(g => g.score));
    return [{ id, displayName, total, average: total / games.length, cells }];
  }).sort((a, b) => b.average - a.average || a.displayName.localeCompare(b.displayName));

  const summary = summarize(scores.map(g => g.score));
  const best = rows[0]?.average ?? null;
  return {
    seasons: seasons(history), sessions, session, columns, rows, summary, best,
    highPlayers: rows.filter(r => r.cells.flat().some(score => score === summary.high)).map(r => r.displayName),
    bestPlayers: rows.filter(r => r.average === best).map(r => r.displayName),
  };
}

export type GamePage = ReturnType<typeof gameHistory>;
export type NightPage = ReturnType<typeof bowlingNights>;
