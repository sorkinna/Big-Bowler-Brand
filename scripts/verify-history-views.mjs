// Node 24. Offline checks use only the private normalized snapshot.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gameHistory, bowlingNights } from "../src/lib/history-views.ts";

const history = JSON.parse(readFileSync(new URL("../data/normalized/history.json", import.meta.url)));
const query = values => new URLSearchParams(values);
const sessions = new Map(history.sessions.map(s => [s.id, s]));
const names = new Map(history.players.map(p => [p.id, p.displayName]));
const records = history.gameScores.map(g => ({
  date: sessions.get(g.sessionId).date, player: names.get(g.playerId),
  season: sessions.get(g.sessionId).season, gameNumber: g.gameNumber, score: g.score,
}));
const canonical = rows => rows.map(r => JSON.stringify([r.player, r.date, r.season, r.gameNumber, r.score])).sort();
const pins = rows => rows.reduce((sum, g) => sum + g.score, 0);
const checkPublic = result => assert.doesNotMatch(JSON.stringify(result), /worksheet|cell"|s\d+-[A-Z]+\d+|sb_secret_/);

assert.equal(names.size, 18);
assert.equal(records.length, 721);
for (const sort of ["date", "player", "score"]) {
  for (const direction of ["asc", "desc"]) {
    const rows = [];
    for (let page = 1; page <= 29; page++) {
      const result = gameHistory(history, query({ sort, direction, page }));
      assert.equal(result.pages, 29);
      assert.equal(result.rows.length, page < 29 ? 25 : 21);
      assert.equal(result.summary.average, 98781 / 721);
      checkPublic(result);
      rows.push(...result.rows);
    }
    assert.deepEqual(canonical(rows), canonical(records));
    const values = rows.map(r => r[sort]);
    const sorted = [...values].sort((a,b) => sort === "score" ? a-b : a.localeCompare(b));
    assert.deepEqual(values, direction === "asc" ? sorted : sorted.reverse());
  }
}

const params = query({ season: 1, start: "2023-01-10", end: "2023-04-04" });
params.append("player", "player-aaron");
params.append("player", "player-jared");
const filtered = gameHistory(history, params);
const expected = records.filter(r => r.season === 1 && ["Aaron","Jared"].includes(r.player)
  && r.date >= "2023-01-10" && r.date <= "2023-04-04");
assert(expected.length > 25);
assert.equal(filtered.summary.average, pins(expected) / expected.length);
assert.equal(filtered.summary.high, Math.max(...expected.map(r => r.score)));
assert.equal(filtered.summary.games, expected.length);
assert.equal(filtered.rows[0].date, "2023-04-04");
assert.equal(gameHistory(history, query({ start: "2099-01-01" })).summary.average, null);

const latest = bowlingNights(history, query());
assert.equal(latest.session.date, "2026-12-10");
assert.equal(latest.sessions.length, 34);
assert.equal(bowlingNights(history, query({ season: 1 })).session.date, "2023-04-04");
for (const session of latest.sessions) {
  const night = bowlingNights(history, query({ session: session.id }));
  checkPublic(night);
  const games = history.gameScores.filter(g => g.sessionId === session.id);
  assert.equal(night.summary.games, games.length);
  assert.equal(night.summary.average, pins(games) / games.length);
  assert.equal(night.rows.length, new Set(games.map(g => g.playerId)).size);
  for (const row of night.rows) {
    const player = games.filter(g => g.playerId === row.id);
    assert.equal(row.total, pins(player));
    assert.equal(row.average, pins(player) / player.length);
    assert.deepEqual(row.cells.flat().sort(), player.map(g => g.score).sort());
  }
}

const fixture = {
  players: history.players.slice(0, 2), sessions: [history.sessions[0]],
  gameScores: [[0, null, 100], [0, 2, 200], [0, 2, 200], [0, null, 0], [1, 1, 200], [1, 3, 50]]
    .map(([p, gameNumber, score], i) => ({
      id: String(i), sessionId: history.sessions[0].id, playerId: history.players[p].id, score, gameNumber,
    })),
};
const tied = bowlingNights(fixture, query());
assert.deepEqual(tied.columns, [1, 2, 3, null]);
assert.deepEqual(tied.rows.find(r => r.id === fixture.players[0].id).cells, [[], [200,200], [], [100,0]]);
assert.equal(tied.best, 125);
assert.equal(tied.highPlayers.length, 2);
assert.equal(tied.bestPlayers.length, 2);
assert.equal(gameHistory(fixture, query()).rows.filter(r => r.gameNumber === null).length, 2);
console.log("All pages, filters, 34 nights, ties, repeated and unknown games passed.");
