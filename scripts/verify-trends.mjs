import { scoreAxis } from "../src/components/destinations/scoreAxis.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildTrends } from "../src/lib/trends.ts";

const history = JSON.parse(readFileSync(new URL("../data/normalized/history.json", import.meta.url)));
const ids = history.players.map(p => p.id);
function trends(source, players, chart, options = {}) {
  const query = new URLSearchParams({ chart, ...options });
  for (const id of players) query.append("player", id);
  const data = buildTrends(source, query);
  assert.doesNotMatch(JSON.stringify(data), /worksheet|cell|sessionId|s\d+-[A-Z]+\d+|sb_secret_/);
  return data;
}
const dates = new Map(history.sessions.map(s => [s.id, s]));
const all = trends(history, ids, "games");
assert.equal(all.series.flatMap(s => s.points).length, 721);
assert.equal(all.axis.length, 34);
assert.deepEqual(all.axis, [...all.axis].sort());
const seasons = trends(history, ids, "seasons", { season: 1 });
assert.deepEqual(seasons.axis, ["1","2","3","4","5"]);
const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
for (const { id, points } of all.series) {
  const games = history.gameScores.filter(g => g.playerId === id);
  const original = games.map(g => [dates.get(g.sessionId).date, g.gameNumber, g.score]);
  assert.deepEqual(points.map(p => [p.key, p.gameNumber, p.value]), original);
  const averages = seasons.series.find(s => s.id === id).points;
  for (const key of seasons.axis) {
    const scores = games.filter(g => dates.get(g.sessionId).season === Number(key)).map(g => g.score);
    const point = averages.find(p => p.key === key);
    if (!scores.length) assert.equal(point, undefined);
    else assert.deepEqual(point, { key, value: mean(scores), games: scores.length });
  }
}
assert.equal(ids.length, 18);
for (const season of ["", ...seasons.axis]) {
  const nights = trends(history, ids, "nights", { season });
  const sessions = history.sessions.filter(s => !season || String(s.season) === season)
    .sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(nights.axis, sessions.map(s => s.date));
  for (const { id, points } of nights.series) {
    assert.deepEqual(points, sessions.flatMap(s => {
      const scores = history.gameScores.filter(g => g.sessionId === s.id && g.playerId === id).map(g => g.score);
      return scores.length ? [{ key: s.date, season: s.season, games: scores.length, value: mean(scores) }] : [];
    }));
  }
}
for (const values of [[0], [300], [137.4], [119.5, 173.9], [0, 100, 300], [1, 212.5]]) {
  const { ticks, y } = scoreAxis(values);
  const span = ticks.at(-1) - ticks[0];
  assert.ok(ticks[0] >= 0 && ticks.at(-1) <= 300);
  assert.ok(values.every(v => y(v) >= 16 && y(v) <= 235));
  assert.ok(ticks.every((v,i) => v === ticks[0] + i * (ticks[1] - ticks[0])));
  if (Math.max(...values) - Math.min(...values) <= 60) assert.ok(span >= 50 && span <= 80);
}
for (const size of [5,10,20]) {
  for (const season of ["", "1", "5"]) {
    const query = { season, window: size };
    const rolling = trends(history, ids, "rolling", query);
    const individual = trends(history, ids, "games", { season });
    assert.deepEqual(rolling.axis, individual.axis);
    rolling.series.forEach(({ points }, i) => {
      const games = individual.series[i].points;
      assert.equal(points.length, Math.max(0, games.length - size + 1));
      points.forEach((point, j) => {
        const slice = games.slice(j, j + size);
        assert.equal(point.value, mean(slice.map(p => p.value)));
        assert.equal(point.key, slice.at(-1).key);
        assert.equal(point.gameNumber, slice.at(-1).gameNumber);
      });
    });
  }
}
assert.deepEqual(trends(history, ids, "rolling"), trends(history, ids, "rolling", { window: 10 }));

const sample = {
  players: [{id:"a"}, {id:"b"}],
  sessions: [
    {id:"late", date:"2026-12-10", season:3},
    {id:"early", date:"2024-12-10", season:1},
    {id:"middle", date:"2025-12-10", season:2},
  ],
  gameScores: [
    ["late", 10, 240], ["early", null, 200], ["late", 2, 215],
    ["late", 1, 175], ["late", 2, 215], ["early", null, 200],
  ].map(([sessionId,gameNumber,score], i) =>
    ({playerId:"a", id:String(i), sessionId, gameNumber, score})),
};
const points = (kind, options) => trends(sample, ["a"], kind, options).series[0].points;
assert.deepEqual(points("games").map(p => p.gameNumber), [null,null,1,2,2,10]);
assert.deepEqual(points("seasons").map(p => p.key), ["1","3"]);
assert.deepEqual(points("best").map(p => p.value), [200,215,240]);
assert.deepEqual(points("best", {season:3}), [
  {key:"2026-12-10", value:200, carriedFrom:"2024-12-10", gameNumber:null},
  {key:"2026-12-10", value:215, gameNumber:2},
  {key:"2026-12-10", value:240, gameNumber:10},
]);
assert.equal(points("best", {season:2})[0].value, 200);
assert.deepEqual(points("rolling", {season:3,window:5}), []);
assert.equal(trends(sample, ["a","b"], "games").series[1].points.length, 0);
for (const query of ["", "player=x", "player=a&player=a", "player=a&window=0", "player=a&chart=x","player=a&season=9"]) {
  assert.equal(buildTrends(sample, new URLSearchParams(query)), null);
}
console.log("Trends passed for all 721 scores, night and season averages, axis bounds, rolling windows and records.");
