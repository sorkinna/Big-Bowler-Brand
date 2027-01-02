import assert from "node:assert/strict";
import { projectedPins, balancedTeams, estimatedAverages, randomTeams, standings, validateTeams } from "../src/lib/competition.ts";
import { baseline } from "./seed-history.mjs";

const ids = ["a","b","c","d","e"];
const scores = (...values) => values.map((score,i)=>({playerId:ids[i],score}));
const even = ids.slice(0,4);
const lanes = [["a","b"],["c","d"]];
validateTeams(even,lanes);
assert.throws(()=>validateTeams(even,[even,[]]));
assert.throws(()=>validateTeams(even,[["a","b"],["c","c"]]));
assert.throws(()=>validateTeams(even,[["a","b"],["c","z"]]));
for (const roster of [even,ids]) {
  const teams = randomTeams(roster,()=>0);
  validateTeams(roster,teams);
  assert.ok(Math.abs(teams[0].length-teams[1].length)<=1);
  assert.notDeepEqual(teams.flat(),roster);
}
const history = [...scores(200,170,140,110),...scores(180)];
const estimates = estimatedAverages(ids,history);
assert.equal(estimates.get("a"),190);
assert.equal(estimates.get("e"),160);
assert.equal(projectedPins(["a","b","e"],estimates,2,15),375);
assert.equal(projectedPins(["a","b","e"],estimates),520);
assert.throws(()=>balancedTeams(ids,[]));
assert.deepEqual(balancedTeams(even,history),[["a","d"],["b","c"]]);
assert.deepEqual(balancedTeams(ids,history,1),[["a","c","d"],["b","e"]]);
assert.deepEqual(balancedTeams([...ids].reverse(),history,1),balancedTeams(ids,history,1));
assert.throws(()=>balancedTeams(ids,history,3));
const raw = [scores(0,200,100,100), scores(100,110,0,110)];
const game = standings(lanes,raw);
assert.deepEqual(game.totals,[410,310]);
assert.equal(game.winner,1);
assert.deepEqual(game.results.map(g=>g.winner),[null,1]);
assert.deepEqual(game.results[1].highPlayers,["b","d"]);
assert.deepEqual(game.players[0],{playerId:"a",high:100,average:50});
const uneven = [["a","b","c"],["d","e"]];
const games = [scores(180,150,120,170,170),scores(100,100,100,150,150)];
const rules = {bestN:2,handicap:[10,0]};
const night = standings(uneven,games,rules);
assert.deepEqual(night.results[0].cumulative,[340,340]);
assert.deepEqual(night.results[1].lanes[0].players,["a","b"]);
assert.equal(night.players[2].average,110);
assert.equal(night.players[2].high,120);
assert.deepEqual(night.totals,[550,640]);
assert.equal(night.winner,2);
assert.equal(standings(uneven,games).winner,1);
assert.equal(standings(lanes,[raw[0]]).winner,null);
assert.equal(standings(lanes,[]).players[0].average,null);
assert.throws(()=>standings(lanes,[scores(0,0)]));
assert.throws(()=>standings(lanes,[scores(0,0,0,301)]));
assert.throws(()=>standings(uneven,games,{bestN:3}));
for (const h of [-1,301,1.5]) assert.throws(()=>standings(lanes,raw,{handicap:[h,0]}));
const fixture = baseline();
assert.equal(estimatedAverages(["new","another"],fixture.gameScores).get("new"),98781/721);
const roster = fixture.players.map(p=>p.id);
validateTeams(roster,balancedTeams(roster,fixture.gameScores));
console.log("Team assignment, projections, scoring, standings and individual results passed.");

const { countingForTeams, recommendHandicap } = await import("../src/lib/competition.ts");
assert.equal(countingForTeams(lanes, 1),0);
assert.equal(countingForTeams(uneven),2);
assert.equal(countingForTeams(uneven,0),0);
assert.equal(countingForTeams(uneven,1),1);
assert.equal(countingForTeams([["a"],["b","c"]],2),1);
assert.equal(countingForTeams([[],["b","c"]]),0);
for (const [a,b,expected] of [
  [120,120,[0,0]], [120,140,[0,0]], [140.01,120,[0,10]],
  [120,144.99,[10,0]], [120,145,[15,0]], [174,120,[0,25]],
  [0,900,[300,0]],
]) assert.deepEqual(recommendHandicap(a,b),expected);
assert.deepEqual(recommendHandicap(...uneven.map(t=>projectedPins(t,estimates,2))),[0,45]);

// Keep the first save pending as the user edits again and presses Start.
const { draftWriter } = await import("../src/components/destinations/competition/client.ts");
const calls = [];
let unblock;
const gate = new Promise(resolve=>{unblock=resolve;});
let failStart = true;
globalThis.fetch = async (path,init)=>{
  const input = JSON.parse(init.body);
  calls.push([path.split("/").pop(),input.expected,input.pins1]);
  if (calls.length===1) await gate;
  if (path.endsWith("/start") && failStart) {
    failStart=false;
    return Response.json({error:"unavailable"},{status:503});
  }
  return Response.json({result:input.expected+1});
};
const draft = draftWriter("local",2,"{}");
const first = draft.save('{"pins1":5}');
const latest = '{"pins1":18}';
const start = draft.start(latest);
await Promise.resolve();
assert.equal(calls.length,1);
unblock();
await first;
await assert.rejects(start,/unavailable/);
await draft.start(latest);
assert.deepEqual(calls,[["setup",2,5],["setup",3,18],["start",4,undefined],["start",4,undefined]]);
console.log("Counting, recommendations and serialized draft/start retries passed.");
