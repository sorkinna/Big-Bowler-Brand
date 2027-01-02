// Offline, Node 24+. Compare the application to the independent import summary.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildBoards, rankPlayers } from "../src/lib/leaderboard.ts";
import { baseline, renderSeed } from "./seed-history.mjs";

const history = baseline();
assert.doesNotMatch(renderSeed(history), /player-jayla|player-banks/i);
for (const id of ["player-jayla", "player-banks"]) {
  assert.throws(() => renderSeed({ ...history, players: [{ id }] }), /excluded player/);
  assert.throws(() => renderSeed({ ...history, gameScores: [{ playerId: id }] }), /excluded player/);
}
const summary = JSON.parse(readFileSync(new URL("../data/normalized/summary.json", import.meta.url)));
const boards = buildBoards(history);
assert.equal(boards.length, 6);
assert.doesNotMatch(JSON.stringify(boards), /worksheet|cell|gameNumber|sessionId|s\d+-[A-Z]+\d+/);

function checkTotals(row, scores) {
  assert.equal(row.games, scores.length);
  assert.equal(row.high, Math.max(...scores));
  assert.equal(row.pins, scores.reduce((sum, score) => sum + score, 0));
}

for (const board of boards) {
  const sessions = history.sessions.filter(s => !board.season || board.season === s.season);
  const games = history.gameScores.filter(g => sessions.some(s => s.id === g.sessionId));
  checkTotals(board.club, games.map(g => g.score));
  assert.equal(board.nights, sessions.length);
  assert.equal(board.club.games, board.season ? summary.scoresPerSeason[board.season] : summary.games);
  assert.equal(board.players.length, new Set(games.map(g => g.playerId)).size);
  for (const player of board.players) {
    checkTotals(player, games.filter(g => g.playerId === player.id).map(g => g.score));
    if (!board.season) {
      assert.deepEqual({
        games: player.games,
        average: Number((player.pins / player.games).toFixed(2)),
        high: player.high,
      }, summary.byPlayer[player.displayName]);
    }
  }
  for (const min of [0, 10, 25, 50]) {
    for (const metric of ["average", "pins", "high", "games"]) {
      const rows = rankPlayers(board, metric, min);
      assert.equal(rows.length, board.players.filter(p => p.games >= min).length);
      const value = p => metric === "average" ? p.pins / p.games : p[metric];
      rows.forEach((row, index) => {
        assert.ok(row.games >= min);
        assert.equal(row.rank, 1 + rows.filter(p => value(p) > value(row)).length);
        if (index) assert.ok(value(rows[index - 1]) >= value(row));
      });
    }
  }
}
console.log("Local aggregates, projection and 96 ranking/filter cases passed.");
