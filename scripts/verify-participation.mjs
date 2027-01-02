import assert from "node:assert/strict";
import { groupObservations, matchGroup, photoChecks, reconcileGroups } from "../src/lib/photo-scores.ts";
import { initialReview, mergePhotos, reviewMatrix } from "../src/lib/score-review.ts";
import { standings } from "../src/lib/competition.ts";

// Synthetic locked roster. Zeroes below are displayed observations, not
// replacements for missing values. Each row has a different attendance pattern.
const rows = [
  ["Mira", 2, [0, 0, 184, 128, 144]],
  ["Tess", 2, [177, 213, 0, 0, 0]],
  ["Kai", 1, [182, 193, 0, 175, 132]],
  ["Zara", 1, [201, 0, 152, 203, 119]],
  ["Uma", 1, [133, 0, 156, 189, 188]],
  ["Luz", 1, [119, 135, 0, 170, 209]],
];
const roster = rows.map(([displayName,lane],i)=>({displayName,lane,playerId:"p"+i}));
const ids = roster.map(p=>p.playerId);
const teams = [1,2].map(n=>roster.filter(p=>p.lane===n).map(p=>p.playerId));
const sum = a=>a.reduce((s,x)=>s+x,0);
function page(lane,numbers,first=1,last=5) {
  const subset=rows.filter(r=>r[1]===lane);
  const players=subset.map(([name,,scores])=>({
    name:name==="Kai"?"Comet":name, scores:numbers.map(n=>scores[n-1]),
    total:sum(scores.slice(first-1,last)), handicap:null,
  }));
  const games=numbers.map((number,j)=>{
    const pins=sum(players.map(p=>p.scores[j]));
    return {number,pins,handicap:8,total:pins+8};
  });
  const pins=sum(players.map(p=>p.total)), handicap=8*(last-first+1);
  return {lane:lane===1?73:104,rangeStart:first,rangeEnd:last,players,games,
    pins,handicap,total:pins+handicap,warnings:[]};
}
const pages=[page(1,[5,4]),page(2,[1,2,3,4],1,4),page(1,[2]),page(2,[5],5,5),page(1,[1,3,4])];
pages[4].players.reverse();
const empty=()=>initialReview({games:[],revision:0});
function processPages(batches, aliases={}) {
  let draft=empty(), prompts=0;
  for(const batch of batches){
    const groups=groupObservations(batch);
    const maps=groups.map(g=>matchGroup(g,roster,aliases,draft.sources));
    groups.forEach((group,i)=>group.players.forEach(({name},j)=>{
      if(!maps[i].ids[j]){
        assert.equal(name,"Comet");
        prompts++;
        maps[i].ids[j]="p2";
      }
    }));
    const result=reconcileGroups(groups,maps,roster,draft.sources?draft.games:[]);
    assert.deepEqual(result.issues,[]);
    assert.deepEqual(result.conflicts,[]);
    draft=mergePhotos(draft,result.games,result.sources);
    assert.deepEqual(photoChecks(draft.sources,roster,draft.games).feedback,[]);
  }
  return {draft,prompts};
}
function* permutations(items) {
  if(!items.length)yield [];
  for(const item of items)for(const rest of permutations(items.filter(x=>x!==item)))yield [item,...rest];
}
const expected=Array.from({length:5},(_,j)=>rows.map((row,i)=>row[2][j]===0?
  {playerId:ids[i],didNotBowl:true}:{playerId:ids[i],score:row[2][j]}));
let cases=0;
for(const order of permutations(pages)){
  for(const batches of [[order],order.map(p=>[p]),[order.slice(0,2),order.slice(2)]]){
    const {draft,prompts}=processPages(batches);
    assert.equal(prompts,1);
    assert.deepEqual(reviewMatrix(draft,ids),expected);
    cases++;
  }
}
assert.equal(cases,360);
assert.equal(processPages([pages],{comet:"p2"}).prompts,0);
const result=standings(teams,expected,{bestN:2,handicap:[3,11]});
assert.deepEqual(result.results.map(g=>g.bestN),[1,1,1,1,1]);
assert.equal(result.players.find(p=>p.playerId==="p0").average,(184+128+144)/3);
assert.equal(result.players.find(p=>p.playerId==="p1").average,195);
assert.equal(result.players.find(p=>p.playerId==="p2").average,(182+193+175+132)/4);
assert.equal(result.results[1].lanes[0].adjusted,196);
assert.equal(result.results[1].lanes[1].adjusted,224);
const unreadable=structuredClone(pages);
unreadable[2].players[0].scores[0]=null;
unreadable[3].players.pop();
const partial=processPages([unreadable]).draft;
assert.equal(partial.games[1].p2,undefined);
assert.equal(partial.games[4].p1,undefined);
assert.equal(reviewMatrix(partial,ids)[1],null);
assert.equal(reviewMatrix(partial,ids)[4],null);
const small=[["x"],["y"]];
const solo=standings(small,[[{playerId:"x",score:0},{playerId:"y",didNotBowl:true}]],{handicap:[17,23]});
assert.deepEqual(solo.totals,[0,0]);
assert.equal(solo.players[0].average,0);
assert.equal(solo.players[1].average,null);
assert.equal(solo.contested,false);

// A bounded page may carry later game numbers, including after earlier uploads.
const longRoster=[{playerId:"x",lane:1,displayName:"Nia"},{playerId:"y",lane:2,displayName:"Bo"}];
const longPages=longRoster.flatMap((p,i)=>[0,12,24].map(offset=>{
  const games=Array.from({length:12},(_,j)=>({number:offset+j+1,pins:110+i,handicap:0,total:110+i}));
  const total=36*(110+i);
  return {lane:40+i,rangeStart:1,rangeEnd:36,games,pins:total,handicap:0,total,warnings:[],
    players:[{name:p.displayName,scores:games.map(g=>g.pins),total,handicap:null}]};
}));
const groups=groupObservations(longPages.reverse());
const mapped=groups.map(g=>matchGroup(g,longRoster,{}));
const long=reconcileGroups(groups,mapped,longRoster,[]);
assert.equal(long.games.length,36);
assert.deepEqual(long.issues,[]);
assert.deepEqual(long.feedback,[]);
assert.deepEqual(long.games[35],{x:"110",y:"111"});
const bad=structuredClone(longPages[0]);
bad.games[0].number=32000;
const suspicious=groupObservations([bad]);
assert.ok(reconcileGroups(suspicious,suspicious.map(g=>matchGroup(g,longRoster,{})),longRoster,[]).issues.length);
console.log("Synthetic attendance, roster, pagination, ordering and batching checks passed.");
