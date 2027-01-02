import assert from "node:assert/strict";
import { comparePlayers } from "../src/lib/comparison.ts";

const sessions = ["2025-12-03", "2025-12-10", "2026-11-05"].map((date, i) =>
  ({ id: String(i), date, season: i === 2 ? 5 : 4 }));
const players = ["a", "b", "c", "d"].map(id => ({ id, displayName: id }));
const games = [];
function record(playerId, session, gameNumber, score) {
  games.push({ id: "private" + games.length, playerId, sessionId: String(session),
    gameNumber, score, worksheet: "private", cell: "private" });
}
const get = (ids = "ab", options = {}) => {
  const params = new URLSearchParams(options);
  for (const id of ids) params.append("player", id);
  return comparePlayers({ players, sessions, gameScores: [...games].reverse() }, params);
};

record("a", 0, 1, 100);
record("a", 0, 2, 150);
record("a", 0, 3, 200);
record("b", 0, 1, 90);
record("b", 0, 2, 160);
record("b", 0, 3, 200);
const first = get();
assert.deepEqual(first.rows[0], {
  id: "a", games: 3, nights: 1, average: 150, median: 150, high: 200,
  games200: 1, percent150: 2 / 3 * 100, deviation: Math.sqrt(5000 / 3), recent: 150, sample: 3,
});
assert.deepEqual(first.matchup.sides[0], {
  id: "a", wins: 1, margin: 10, winPercent: 1 / 3 * 100, average: 150,
});
assert.equal(first.matchup.sides[1].wins, 1);
assert.equal(first.matchup.ties, 1);
assert.equal(first.matchup.streak, 0);
assert.equal(first.matchup.last, null);
assert.deepEqual(first.leaders.find(l => l.metric === "average").ids, ["a","b"]);
assert.deepEqual(first.leaders.find(l => l.metric === "deviation").ids, ["a"]);
assert(!first.leaders.some(l => ["games","nights"].includes(l.metric)));

record("a", 0, null, 300);
record("b", 0, null, 0);
record("a", 0, 4, 200);
record("a", 0, 4, 200);
record("b", 0, 4, 175);
record("a", 0, 5, 100);
record("b", 0, 5, 120);
record("b", 0, 5, 140);
assert.deepEqual(get().matchup, first.matchup);
assert.equal(get().rows[0].games, 7);
assert.equal(get().rows[0].high, 300);

record("c", 0, 8, 160);
record("a", 1, 10, 175);
record("b", 1, 10, 100);
record("b", 1, 2, 180);
record("a", 1, 2, 125);
record("a", 2, 1, 150);
record("b", 2, 1, 140);
record("c", 2, 2, 130);
const pair = get();
assert.equal(pair.matchup.count, 6);
assert.equal(pair.matchup.last, "a");
assert.equal(pair.matchup.streak, 2);
assert.deepEqual(pair.matchup.sides.map(p => p.wins), [3,2]);
assert.deepEqual(pair.matchup.sides.map(p => p.margin), [75,55]);
assert.equal(pair.matchup.sides[0].winPercent, 50);
assert.equal(get("ab", { season: "4" }).matchup.streak, 1);
assert.equal(get("ab", { season: "5" }).matchup.count, 1);
assert.equal(get("ac").matchup.count, 0);
assert.equal(get("ac").matchup.sides[0].winPercent, null);
const multi = get("abc", { shared: "1" });
assert.equal(multi.matchup, null);
assert.deepEqual(multi.rows.map(r => r.nights), [2,2,2]);
assert.deepEqual(multi.rows.map(r => r.games), [8,8,2]);
assert.equal(multi.rows[2].median, 145);
assert.equal(multi.rows[2].recent, 145);
assert.equal(multi.rows[2].sample, 2);
assert.equal(get("ac", {shared:"1"}).rows[0].games, 8);
assert.equal(get("ac").rows[0].games, 10);
assert.equal(get("ac", {shared:"1", season:"5"}).rows[0].games, 1);
assert.equal(get("ac", {shared:"1", season:"5"}).matchup.count, 0);
assert.equal(pair.matchup.sides[1].average, (90+160+200+100+180+140)/6);
const missing = get("ad").rows[1];
assert.equal(missing.games, 0);
for (const key of ["average","high","median","deviation","percent150","games200","recent"]) assert.equal(missing[key], null);
assert(get("abd", {shared:"1"}).rows.every(r => r.games === 0));
assert.equal(get("ac", {season:"5"}).rows[0].deviation, 0);
for (let i = 2; i <= 12; i++) record("a", 2, i, i);
assert.equal(get().rows[0].recent, 7.5);
assert.equal(get().rows[0].sample, 10);
assert.equal(get("ab", {season:"4"}).rows[0].sample, 9);
assert.doesNotMatch(JSON.stringify(get()), /worksheet|cell|private|sb_secret_/);
for (const bad of [get("a"), get("aa"), get("az"), get("ab",{season:"0"}), get("ab",{shared:"yes"})]) {
  assert.equal(bad, null);
}
console.log("Comparison statistics, validation, intersections and head-to-head checks passed.");
