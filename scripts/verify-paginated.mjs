import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {groupObservations,matchGroup,photoChecks,reconcileGroups} from "../src/lib/photo-scores.ts";
import {mergePhotos,reviewMatrix} from "../src/lib/score-review.ts";

const fixture=JSON.parse(readFileSync("data/source/scoreboards/paginated.json","utf8"));
const {rows}=fixture;
const roster=rows.map(([l,,displayName],i)=>({playerId:"p"+i,displayName,lane:l===9?2:1}));
function monitors({rows,totals,pins,pages}){
return pages.map(([lane,start])=>({
  lane,rangeStart:1,rangeEnd:totals[lane].length,total:pins[lane],pins:pins[lane],handicap:0,warnings:[],
  games:totals[lane].slice(start-1,start+2).map((total,j)=>({number:start+j,total,pins:total,handicap:0})),
  players:rows.filter(r=>r[0]===lane).map(([,name,,scores,total])=>({
    name,total,handicap:null,scores:scores.slice(start-1,start+2),
  })),
}));
}
const pages=monitors(fixture);
function* orders(list){
  if(!list.length)yield [];
  for(const p of list)for(const rest of orders(list.filter(x=>x!==p)))yield [p,...rest];
}
function review(batches,prior=[],original=[]){
  const groups=groupObservations(batches.flat());
  const maps=groups.map(g=>matchGroup(g,roster,{},prior));
  const prompts=[];
  for(const [i,g] of groups.entries()){
    assert.equal(maps[i].lane,g.lane===9?2:1);
    for(const [j,p] of g.players.entries()){
      if(maps[i].ids[j])continue;
      prompts.push(p.name.toLowerCase());
      maps[i].ids[j]="p"+rows.findIndex(r=>r[1].toLowerCase()===p.name.toLowerCase());
    }
  }
  return {...reconcileGroups(groups,maps,roster,original),prompts:prompts.sort()};
}
let cases=0;
for(const order of orders(pages)){
  for(let mask=0;mask<8;mask++){
    const batches=[[]];
    order.forEach((page,i)=>{
      if(i && (mask & (1<<(i-1)))) batches.push([]);
      batches.at(-1).push(page);
    });
    const result=review(batches);
    assert.deepEqual(result.prompts,["gj","jc","rd"]);
    assert.deepEqual(result.issues,[]);
    assert.deepEqual(result.conflicts,[]);
    assert.deepEqual(result.feedback,[]);
    assert.ok(result.checks.every(c=>c.status==="Passed"));
    assert.equal(result.checks.filter(c=>c.label.includes("Games 1–6 pins")).length,9);
    assert.equal(result.games.length,6);
    const values=result.games.flatMap(g=>Object.values(g).map(Number));
    assert.equal(values.length,42);
    assert.equal(values.reduce((a,b)=>a+b),6081);
    rows.forEach(([, , ,expected,total],i)=>{
      const scores=result.games.map(g=>Number(g["p"+i]));
      assert.deepEqual(scores,expected);
      assert.equal(scores.reduce((a,b)=>a+b),total);
    });
    const draft=mergePhotos({games:[],warnings:[],unresolved:[]},result.games,result.sources);
    assert.equal(draft.games[5].p0,null);
    assert.deepEqual(photoChecks(draft.sources,roster,draft.games).feedback,[]);
    const matrix=reviewMatrix(draft,roster.map(p=>p.playerId));
    assert.deepEqual(matrix[5][0],{playerId:"p0",didNotBowl:true});
    assert.equal(matrix.flat().filter(e=>"score" in e).length,41);
    cases++;
  }
}
assert.equal(cases,192);
for(const page of pages){
  const partial=review([[page]]);
  assert.deepEqual(partial.feedback,[]);
  assert.equal(partial.games.length,6);
  assert.equal(partial.games.flatMap(g=>Object.values(g)).length,page.players.length*3);
  assert.equal(partial.checks.filter(c=>c.label.includes("Games 1–6")&&c.status==="Passed").length,0);
}
const first=review([[pages[0]]]);
assert.deepEqual(review([[pages[3]]],first.sources,first.games).prompts,[]);
const whole=review([pages]);
const changed=structuredClone(whole.games);
changed[0].p0="165";
assert.ok(photoChecks(whole.sources,roster,changed).feedback.some(s=>s.includes("Game 1 pins")));
const repeat=structuredClone(pages[0]);
repeat.players[0].name="G.J.";
assert.deepEqual(review([pages,[repeat]]).conflicts,[]);
repeat.players[0].scores[1]++;
assert.equal(review([pages,[repeat]]).conflicts.length,1);
const unclear=structuredClone(pages[0]);
unclear.players[1].name=unclear.players[0].name;
assert.equal(groupObservations([unclear])[0].players.length,4);
assert.equal(groupObservations([unclear,{...unclear,lane:10}]).length,2);
console.log("Private six-game matrix passed across 24 orders and eight batch partitions per order.");

const original=JSON.parse(readFileSync("data/source/scoreboards/three-games.json","utf8"));
const originalRoster=original.rows.map(([l,,displayName],i)=>({playerId:"p"+i,displayName,lane:l===22?1:2}));
const originalGroups=groupObservations(monitors(original));
const originalMaps=originalGroups.map(g=>matchGroup(g,originalRoster,{pow:"p0",rd:"p2",gary:"p4"}));
const three=reconcileGroups(originalGroups,originalMaps,originalRoster,[]);
assert.equal(three.games.length,3);
assert.equal(three.games.flatMap(Object.values).length,15);
assert.deepEqual(three.feedback,[]);
assert.deepEqual(three.issues,[]);
original.rows.forEach((r,i)=>assert.deepEqual(three.games.map(game=>+game["p"+i]),r[3]));
console.log("Private original two-monitor matrix passed.");
