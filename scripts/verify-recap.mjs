import assert from "node:assert/strict";
import {buildRecap,completedNights} from "../src/lib/recap.ts";
import {standings} from "../src/lib/competition.ts";

const id="ae143bab-4b0a-489e-84fc-05204cc2aeb1";
const history={
  sessions:["2026-02-01","2026-02-02","2026-02-03"].map((date,i)=>({id:String(i),date,season:2})),
  gameScores:[["Ada",0,90],["Ada",0,110],["Bo",0,100],["Cy",0,150],["Ada",1,299],["Bo",2,300]]
    .map(([playerId,session,score],i)=>({playerId,score,sessionId:String(session),id:session===1?
      `competition-${id}-1-${playerId}`:"workbook-"+i})),
};
assert.deepEqual(completedNights(history),[{id,date:"2026-02-02",season:2}]);

function fixture(teams,rows,rules={}) {
  const participants=teams.flatMap((names,i)=>names.map(playerId=>({playerId,displayName:playerId,lane:i+1})));
  const matrix=rows.map(row=>participants.map(({playerId},i)=>row[i]===null?
    {playerId,didNotBowl:true}:{playerId,score:row[i]}));
  const night={id,date:"2026-02-02",season:2,state:"finalized",participants,settings:rules,
    games:matrix.map((entries,i)=>({gameNumber:i+1,scores:entries.filter(e=>"score" in e),
      absent:entries.filter(e=>e.didNotBowl).map(e=>e.playerId)}))};
  const team=standings(teams,matrix,rules);
  return {...night,standings:team,recap:buildRecap(night,history,team)};
}

const groups=[["Ada","Cy","Em"],["Bo","Di"]];
const night=fixture(groups,[
  [null,150,null,160,0],[160,null,null,120,null],
  [120,100,null,null,80],[null,50,null,null,null],
],{bestN:2,handicap:[0,10]});
const {players,high,total,average,improvement,lanes,margin}=night.recap;
assert.equal(high,160);
assert.deepEqual(players.map(p=>[p.displayName,p.games,p.average,p.delta,p.record]),[
  ["Ada",2,140,40,true],["Bo",2,140,40,true],["Cy",3,100,-50,false],["Di",2,40,null,false],
]);
assert.equal(improvement,40);
assert.deepEqual(players[3].scores,[0,null,80,null]);
assert.equal(total,940);
assert.equal(average,940/9);
assert.deepEqual(lanes.map(l=>[l.pins,l.wins]),[[430,2],[390,1]]);
assert.equal(margin,40);
assert.equal(night.standings.results[3].contested,false);
const tie=fixture([["Ada"],["Fran"]],[[100,100]]);
assert.equal(tie.recap.improvement,0);
assert.equal(tie.standings.winner,null);
assert.equal(tie.recap.players.some(p=>p.record),false);
const solo=fixture([["Lux"],["Rae"]],[[null,0]]);
assert.equal(solo.recap.players.length,1);
assert.equal(solo.recap.average,0);
assert.equal(solo.standings.contested,false);
assert.equal(solo.recap.players[0].record,false);
const long=fixture(groups,Array.from({length:12},()=>[129,100,null,87,71]));
assert.equal(long.recap.players[0].games,12);
assert.equal(long.recap.lanes[0].pins,229*12);
console.log("Recap history, records, participation and team outcomes passed.");
