// No connection string accepted. Boot a fresh, socket-only PostgreSQL cluster.
import { mergePhotos, reviewMatrix } from "../src/lib/score-review.ts";
import { standings } from "../src/lib/competition.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { baseline, renderSeed } from "./seed-history.mjs";
import { buildBoards } from "../src/lib/leaderboard.ts";

import { bowlingNights } from "../src/lib/history-views.ts";
import { comparePlayers } from "../src/lib/comparison.ts";
import { buildTrends } from "../src/lib/trends.ts";

for (const key of Object.keys(process.env)) {
  if (/^(PG|BBB_|SUPABASE_|DATABASE_URL)/.test(key)) delete process.env[key];
}
const { Client } = createRequire(resolve(process.argv[2], "package.json"))("pg");
const bin = resolve(process.argv[3]);
const history = baseline();
const read = file => readFileSync("db/bbb/" + file, "utf8");
const dir = mkdtempSync("/tmp/bbb-pg-");
const cluster = join(dir, "data");
const run = (program, ...args) => execFileSync(join(bin, program), ["-D", cluster, ...args],
  {env: {PATH: "/bin:/usr/bin", LC_ALL:"C"}, stdio:"pipe"});
const clients = [];
async function connect() {
  const client = new Client({host:dir, user:"postgres", database:"postgres", port:5432,
    ssl:false, password:"local-only", statement_timeout:8000});
  await client.connect();
  clients.push(client);
  return client;
}
let started = false;
try {
  run("initdb","-A","trust","-U","postgres","-E","UTF8","--no-locale");
  run("pg_ctl","-l",join(dir,"log"),"-o",`-k ${dir} -h '' -p 5432`,"-w","start");
  started = true;
  const owner = await connect();
  const sql = async (query, params) => (await owner.query(query, params)).rows;
  await sql("create role anon; create role authenticated; create role service_role bypassrls");
  await sql(read("migrations/001_history.sql"));
  await sql(renderSeed(history));
  await sql(read("migrations/002_accounts.sql"));
  const imported = () => sql("select id,player_id,session_id,game_number,score,worksheet,cell,created_at from bbb.game_scores where worksheet is not null order by id");
  const before = await imported();
  await sql(read("migrations/003_competition.sql"));
  assert.deepEqual(await imported(),before);
  const worker = await connect(), other = await connect();
  for (const client of [worker,other]) await client.query("set role service_role");
  const call = async (fn,args=[],client=worker) => {
    const query = `select bbb.${fn}(${args.map((_,i)=>"$"+(i+1)).join(",")}) as result`;
    return (await client.query(query,args)).rows[0].result;
  };
  const snapshot = () => call("history_snapshot");
  const initial = await snapshot();
  const sorted = rows => [...rows].sort((a,b)=>a.id.localeCompare(b.id));
  assert.deepEqual(sorted(initial.players),sorted(history.players));
  assert.deepEqual(sorted(initial.sessions),sorted(history.sessions));
  assert.deepEqual(sorted(initial.gameScores),sorted(history.gameScores.map(g=>({
    id:g.id,playerId:g.playerId,sessionId:g.sessionId,gameNumber:g.gameNumber,score:g.score
  }))));
  const boards = data => buildBoards(data).map(b=>({...b,players:sorted(b.players)}));
  assert.deepEqual(boards(initial),boards(history));
  for (const session of history.sessions) {
    const params = new URLSearchParams({session:session.id});
    assert.deepEqual(bowlingNights(initial,params),bowlingNights(history,params));
  }
  const pair = new URLSearchParams();
  for (const p of history.players.slice(0,2)) pair.append("player",p.id);
  assert.deepEqual(comparePlayers(initial,pair),comparePlayers(history,pair));
  assert.deepEqual(buildTrends(initial,pair),buildTrends(history,pair));
  const [checks] = await owner.query(read("verify.sql"));
  assert.ok(checks.rows.every(r=>r.pass));
  console.log("Local PostgreSQL migration, baseline and Scoreboard passed.");
  // lifecycle
  async function verify() {
    const [tables,functions,base,issues] = await owner.query(read("verify-competition.sql"));
    assert.equal(tables.rows.length,24);
    assert.equal(functions.rows.length,51);
    assert.deepEqual([...tables.rows,...functions.rows].filter(r=>!r.pass),[]);
    assert.deepEqual(Object.values(base.rows[0]).map(Number),[18,5,34,721,98781,3,721]);
    assert.equal(issues.rowCount,0);
  }
  await verify();
  const [admin,keeper,outsider,night,replacement,third,requestId] =
    Array.from({length:7},()=>crypto.randomUUID());
  await sql("insert into bbb.accounts(user_id,role) values ($1,'administrator'),($2,'member')",[admin,keeper]);
  const list = (actor,client) => call("list_resumable_competitions",[actor],client);
  const load = (actor,client) => call("load_competition",[actor,night],client);
  for (const role of ["anon","authenticated"]) {
    await other.query("set role "+role);
    await assert.rejects(call("create_season",[admin,6],other),{code:"42501"});
    await assert.rejects(list(admin,other),{code:"42501"});
    await assert.rejects(load(keeper,other),{code:"42501"});
    await assert.rejects(call("history_snapshot",[],other),{code:"42501"});
  }
  await other.query("set role service_role");
  await assert.rejects(worker.query("update bbb.accounts set role='administrator'"),{code:"42501"});
  await assert.rejects(call("_require_account",[admin,true]),{code:"42501"});
  const reject = (fn,args,pattern) => assert.rejects(call(fn,args),pattern);
  await reject("create_season",[keeper,6],/permission/);
  await reject("register_player",[outsider,requestId,"Test"],/permission/);
  const player = await call("register_player",[admin,requestId,"Test"]);
  assert.equal(await call("register_player",[admin,requestId,"Test"]),player);
  await reject("register_player",[admin,requestId,"Other"],/Conflicting/);
  for (let i=0;i<2;i++) assert.equal(await call("create_season",[admin,6]),6);
  const existing = history.sessions[0];
  await reject("create_competition",[admin,night,existing.season,existing.date,keeper],/already exists/);
  const create = [admin,night,6,"2027-11-11",keeper];
  await reject("create_competition",[keeper,...create.slice(1)],/permission/);
  await reject("create_competition",[...create.slice(0,4),outsider],/permission/);
  for (let i=0;i<2;i++) assert.equal(await call("create_competition",create),0);
  await reject("create_competition",[admin,replacement,...create.slice(2)],{code:"23505"});
  for (const table of ["competition_nights","competition_participants","competition_draft_scores"]) {
    await assert.rejects(worker.query("select * from bbb."+table),{code:"42501"});
  }
  await assert.rejects(list(outsider),{code:"42501"});
  await assert.rejects(load(outsider),{code:"42501"});
  await sql("insert into bbb.accounts(user_id) values ($1)",[outsider]);
  assert.deepEqual(await list(outsider),[]);
  await assert.rejects(load(outsider),{code:"42501"});
  await reject("load_competition",[admin,third],{code:"42501"});
  const summary = {id:night,season:6,date:create[3],state:"setup",revision:0,isScorekeeper:true};
  assert.deepEqual(await list(keeper),[summary]);
  assert.deepEqual(await list(admin),[{...summary,isScorekeeper:false}]);
  assert.deepEqual(await load(keeper),{...summary,participants:[],games:[],
    settings:{assignment:"manual",counting:"all",bestN:null,handicap:null}});
  const ids = [player,...history.players.slice(0,2).map(p=>p.id)];
  const roster = ids.map((playerId,i)=>({playerId,lane:i===2?2:1}));
  const scores = values=>JSON.stringify(values.map((score,i)=>({playerId:ids[i],score})));
  const setup = [keeper,night,0,JSON.stringify(roster),"balanced","best",1,true,300,0];
  const game = [keeper,night,2,1,scores([0,155,160])];
  await reject("start_competition",[keeper,night,0],/Incomplete/);
  await reject("save_game",[keeper,night,0,...game.slice(3)],/Invalid state/);
  await reject("update_setup",[admin,...setup.slice(1)],/keeper/);
  await reject("update_setup",[...setup.slice(0,3),JSON.stringify([...roster,roster[0]]),...setup.slice(4)],{code:"23505"});
  await reject("update_setup",[...setup.slice(0,8),301,0],{code:"23514"});
  assert.equal(await call("update_setup",setup),1);
  assert.equal(await call("update_setup",setup),1);
  await reject("start_competition",[keeper,night,0],/Stale/);
  assert.equal(await call("start_competition",[keeper,night,1]),2);
  await reject("update_setup",[keeper,night,2,...setup.slice(3)],/Invalid state/);
  await reject("finalize_competition",[keeper,night,2],/Incomplete/);
  await reject("save_game",[keeper,night,2,2,game[4]],/sequence/);
  for (const values of [[150,160],[0,301,150],[0,-1,100],[0,1.5,2],[1,null,2],[1,"2",3]]) {
    await reject("save_game",[...game.slice(0,4),scores(values)],/Invalid entries|Incomplete|constraint/);
  }
  const rows = JSON.parse(game[4]);
  const invalid = [{...rows[0],extra:"unreviewed"}, {...rows[0],playerId:"unknown"}];
  for (const entry of invalid) {
    await reject("save_game",[...game.slice(0,4),JSON.stringify([entry,...rows.slice(1)])],/Invalid entries|foreign key/);
  }
  await reject("save_game",[...game.slice(0,4),JSON.stringify([rows[0],rows[1],rows[0]])],{code:"23505"});
  for (let i=0;i<2;i++) assert.equal(await call("save_game",game),3);
  await reject("save_game",[keeper,night,3,1,game[4]],/sequence/);
  await reject("correct_game",[keeper,night,3,1,scores([1,2,301])],{code:"23514"});
  const draft = () => sql("select score from bbb.competition_draft_scores where night_id=$1 order by score",[night]);
  assert.deepEqual((await draft()).map(r=>r.score),[0,155,160]);
  const saved = await load(keeper);
  assert.deepEqual(saved.settings,{assignment:"balanced",counting:"best",bestN:1,handicap:[300,0]});
  assert.deepEqual(saved.participants,roster.map(({playerId,lane},i)=>({
    playerId,lane,displayName:i===0?"Test":history.players[i-1].displayName,
  })).sort((a,b)=>a.lane-b.lane || a.playerId.localeCompare(b.playerId)));
  assert.equal(saved.revision,3);
  assert.deepEqual(saved.games,[{gameNumber:1,scores:sortedScores(rows)}]);
  function sortedScores(values) {
    return [...values].sort((a,b)=>a.playerId.localeCompare(b.playerId));
  }
  assert.deepEqual(await load(admin),{...saved,isScorekeeper:false});
  assert.deepEqual(await list(keeper),[{...summary,state:"in_progress",revision:3}]);
  const corrected = scores([0,165,160]);
  await worker.query("begin");
  try {
    assert.equal(await call("correct_game",[keeper,night,3,1,corrected]),4);
    assert.deepEqual(await load(keeper,other),saved);
  } finally {
    await worker.query("commit");
  }
  const correctedGame = {gameNumber:1,scores:sortedScores(JSON.parse(corrected))};
  assert.deepEqual(await load(keeper,other),{...saved,revision:4,games:[correctedGame]});
  await reject("reassign_scorekeeper",[keeper,night,4,admin],/permission/);
  assert.equal(await call("reassign_scorekeeper",[admin,night,4,admin]),5);
  await assert.rejects(load(keeper),{code:"42501"});
  assert.deepEqual(await list(keeper),[]);
  await reject("save_game",[keeper,night,5,2,game[4]],/keeper/);
  await reject("save_game",[admin,night,4,2,game[4]],/Stale/);
  assert.equal(await call("save_game",[admin,night,5,2,game[4]]),6);
  // Simulate a historical collision arriving after setup, then roll back the fixture.
  const finalize = [admin,night,6];
  await sql("begin");
  await sql("insert into bbb.bowling_sessions(id,season_id,session_date) values('collision',6,'2027-11-11')");
  await assert.rejects(call("finalize_competition",finalize,owner),{code:"23505"});
  await sql("rollback");
  // Force a failure after session creation. No session or revision may survive.
  await sql("begin");
  await sql("alter table bbb.game_scores add constraint simulated_failure check(origin='workbook')");
  await assert.rejects(call("finalize_competition",finalize,owner),{code:"23514"});
  await sql("rollback");
  assert.equal((await draft()).length,6);
  const resumed = await load(admin,other);
  assert.deepEqual(resumed,{...saved,revision:6,games:[correctedGame,{...saved.games[0],gameNumber:2}]});
  const pending = await snapshot();
  assert.deepEqual(pending.gameScores,initial.gameScores);
  assert.deepEqual(pending.sessions,initial.sessions);
  await worker.query("begin");
  const sid = await call("finalize_competition",finalize);
  assert.equal(sid,"s6-2027-11-11");
  assert.deepEqual(await call("history_snapshot",[],other),pending);
  assert.deepEqual(await load(admin,other),resumed);
  assert.deepEqual(await list(admin,other),[{...summary,state:"in_progress",revision:6}]);
  const retry = call("finalize_competition",finalize,other);
  try {
    for (let i=0;i<100;i++) {
      const [{blocked}] = await sql("select $1::integer=any(pg_blocking_pids($2)) blocked",[worker.processID,other.processID]);
      if (blocked) break;
      assert.ok(i<99,"Second connection must wait for the first");
      await new Promise(r=>setTimeout(r,10));
    }
  } finally {
    await worker.query("commit");
  }
  assert.equal(await retry,sid);
  await reject("finalize_competition",[keeper,night,6],/keeper/);
  await reject("correct_game",[admin,night,7,1,game[4]],/Invalid state/);
  await reject("cancel_competition",[admin,night,7],/Invalid state/);
  assert.deepEqual(await list(admin),[]);
  await assert.rejects(load(keeper),{code:"42501"});
  assert.deepEqual(await load(admin),{...resumed,state:"finalized",revision:7});
  const published = await snapshot();
  assert.equal(published.sessions.length,35);
  assert.equal(published.gameScores.length,727);
  assert.deepEqual(published.gameScores.filter(g=>g.sessionId===sid).map(g=>g.score).sort((a,b)=>a-b),[0,0,155,160,160,165]);
  assert.deepEqual(await sql("select count(*)::int as n from bbb.game_scores where origin='competition' and worksheet is null and cell is null"),[{n:6}]);
  assert.equal(buildBoards(published).at(-1).club.games,6);
  assert.equal((await draft()).length,0);
  assert.deepEqual(await imported(),before);
  await call("create_competition",[admin,replacement,6,"2027-11-18",keeper]);
  await call("update_setup",[keeper,replacement,0,setup[3],"manual","best",2,false,0,0]);
  await reject("start_competition",[keeper,replacement,1],/invalid best/);
  await reject("cancel_competition",[keeper,replacement,1],/permission/);
  await call("cancel_competition",[admin,replacement,1]);
  await reject("start_competition",[keeper,replacement,2],/Invalid state/);
  await call("create_competition",[admin,third,6,"2027-11-18",keeper]);
  await call("update_setup",[keeper,third,0,setup[3],"random","all",null,false,0,0]);
  await call("start_competition",[keeper,third,1]);
  await call("cancel_competition",[admin,third,2]);
  assert.deepEqual(await list(keeper),[]);
  assert.deepEqual(await list(admin),[]);
  // A non-admin keeper keeps read access to their own published night.
  const fourth = crypto.randomUUID();
  await call("create_competition",[admin,fourth,6,"2027-11-25",keeper]);
  await call("update_setup",[keeper,fourth,0,setup[3],"manual","all",null,false,0,0]);
  await call("start_competition",[keeper,fourth,1]);
  await call("save_game",[keeper,fourth,2,1,game[4]]);
  await call("finalize_competition",[keeper,fourth,3]);
  const completed = await call("load_competition",[keeper,fourth]);
  assert.equal(completed.state,"finalized");
  assert.deepEqual(completed.games,saved.games);
  assert.deepEqual(await call("load_competition",[admin,fourth]),{...completed,isScorekeeper:false});
  await reject("load_competition",[outsider,fourth],{code:"42501"});
  assert.deepEqual(await list(keeper),[]);
  await verify();
  console.log("Local PostgreSQL grants, lifecycle, rollback and concurrent publication passed.");
  // Upgrade an existing installation, including a previously saved equal-team best-N draft.
  const legacy = crypto.randomUUID(), shared = crypto.randomUUID(), visitor = crypto.randomUUID();
  const equal = JSON.stringify([roster[0],roster[2]]);
  await call("create_competition",[admin,legacy,6,"2027-12-01",keeper]);
  await call("update_setup",[keeper,legacy,0,equal,"manual","best",1,false,0,0]);
  const prior = await snapshot();
  await sql(read("migrations/004_collaboration.sql"));
  assert.deepEqual(await snapshot(),prior);
  await call("start_competition",[outsider,legacy,1]);
  assert.equal((await call("load_competition",[admin,legacy])).settings.counting,"all");
  assert.equal((await load(outsider)).settings.counting,"best");
  for (const role of ["authenticated","anon"]) {
    await other.query("set role "+role);
    await assert.rejects(call("create_club_night",[admin,shared,"2027-12-02"],other),{code:"42501"});
  }
  await other.query("set role service_role");
  const denied = {code:"42501"};
  await reject("reassign_scorekeeper",[admin,legacy,2,admin],denied);
  await reject("create_competition",[admin,shared,6,"2027-12-02",keeper],denied);
  await reject("create_club_night",[visitor,shared,"2027-12-02"],denied);
  await reject("create_season",[keeper,7],denied);
  await reject("register_player",[outsider,crypto.randomUUID(),"Blocked"],denied);
  await call("create_season",[admin,7]);
  const creation = [keeper,shared,"2027-12-02"];
  await call("create_club_night",creation);
  await call("create_season",[admin,8]);
  assert.equal(await call("create_club_night",creation),0);
  assert.equal((await list(outsider)).find(n=>n.id===shared).season,7);
  await assert.rejects(list(visitor),denied);
  await reject("load_competition",[visitor,shared],denied);
  await reject("cancel_competition",[keeper,shared,0],denied);
  const edit = [outsider,shared,0,...setup.slice(3)];
  await reject("update_setup",[visitor,...edit.slice(1)],denied);
  await reject("update_setup",[outsider,shared,0,equal,...edit.slice(4)],/Invalid best/);
  const edits = await Promise.allSettled([
    call("update_setup",edit),call("update_setup",[admin,...edit.slice(1)],other),
  ]);
  assert.equal(edits.filter(e=>e.status==="fulfilled").length,1);
  assert.match(edits.find(e=>e.status==="rejected").reason.message,/Stale/);
  const resume = await call("load_competition",[keeper,shared]);
  assert.equal(resume.revision,1);
  assert.equal(resume.participants.length,3);
  assert.doesNotMatch(JSON.stringify(resume),/isScorekeeper|actor_id|last_command/);
  await reject("start_competition",[visitor,shared,1],denied);
  await call("start_competition",[keeper,shared,1]);
  await call("start_competition",[keeper,shared,1]);
  await reject("save_game",[visitor,shared,2,1,game[4]],denied);
  await call("save_game",[outsider,shared,2,1,game[4]]);
  await call("correct_game",[keeper,shared,3,1,corrected]);
  await reject("finalize_competition",[visitor,shared,4],denied);
  const pub = await call("finalize_competition",[outsider,shared,4]);
  assert.equal(await call("finalize_competition",[outsider,shared,4]),pub);
  assert.equal((await call("load_competition",[admin,shared])).games[0].scores.length,3);
  const audit = await sql("select actor_id,operation from bbb.competition_activity where night_id=$1 order by revision",[shared]);
  assert.deepEqual(audit.map(r=>r.operation),["create","setup","start","save","correct","finalize"]);
  assert.deepEqual(audit.slice(2).map(r=>r.actor_id),[keeper,outsider,keeper,outsider]);
  const adminNight = crypto.randomUUID();
  await call("create_club_night",[admin,adminNight,"2027-12-03"]);
  await call("cancel_competition",[admin,adminNight,0]);
  const scoreNight = crypto.randomUUID();
  await call("create_club_night",[admin,scoreNight,"2027-12-04"]);
  await call("update_setup",[keeper,scoreNight,0,...setup.slice(3)]);
  await call("start_competition",[outsider,scoreNight,1]);
  const raced = await Promise.allSettled([
    call("save_game",[keeper,scoreNight,2,1,game[4]]),
    call("save_game",[outsider,scoreNight,2,1,corrected],other),
  ]);
  assert.equal(raced.filter(e=>e.status==="fulfilled").length,1);
  assert.match(raced.find(e=>e.status==="rejected").reason.message,/Stale/);
  for (let i=2;i<=5;i++) await call("save_game",[keeper,scoreNight,i+1,i,game[4]]);
  const reloaded = await call("load_competition",[outsider,scoreNight],other);
  assert.equal(reloaded.revision,7);
  assert.deepEqual(reloaded.games.map(g=>g.gameNumber),[1,2,3,4,5]);
  const [tableChecks,routineChecks,workbook,issues004,auditIssues] = await owner.query(read("verify-collaboration.sql"));
  assert.equal(tableChecks.rowCount,27);
  assert.equal(routineChecks.rowCount,54);
  assert.deepEqual([...tableChecks.rows,...routineChecks.rows].filter(r=>!r.pass),[]);
  assert.equal(issues004.rowCount+auditIssues.rowCount,0);
  assert.deepEqual(Object.values(workbook.rows[0]).map(Number),[18,5,34,721,98781,3,721]);
  assert.deepEqual(await imported(),before);
  await sql(read("migrations/005_scoreboard_aliases.sql"));
  const privileges=await owner.query(read("verify-aliases.sql"));
  assert.deepEqual(privileges.rows.map(r=>r.pass),[true,true,true]);
  const remember=[keeper,scoreNight,"speedy",roster[0].playerId];
  await reject("confirm_scoreboard_alias",[visitor,...remember.slice(1)],denied);
  await reject("roster_aliases",[visitor,scoreNight],denied);
  await reject("confirm_scoreboard_alias",[keeper,shared,...remember.slice(2)],/Invalid roster/);
  await reject("confirm_scoreboard_alias",[...remember.slice(0,3),"missing"],/Invalid roster/);
  assert.equal(await call("confirm_scoreboard_alias",remember),true);
  assert.equal(await call("confirm_scoreboard_alias",remember),true);
  assert.equal(await call("confirm_scoreboard_alias",[admin,scoreNight,"speedy",roster[1].playerId]),false);
  assert.deepEqual(await call("roster_aliases",[outsider,scoreNight]),{speedy:roster[0].playerId});
  assert.deepEqual(await call("roster_aliases",[keeper,shared]),{});
  console.log("005 alias permissions, roster scope and confirmation passed.");
  console.log("004 permissions, collaborative lifecycle, concurrency and activity checks passed.");
  await sql(read("migrations/006_submit_results.sql"));
  async function verifyParticipation(){
    const [rights,issues]=await owner.query(read("verify-results.sql"));
    assert.deepEqual(rights.rows.map(r=>r.pass),[true,true,true]);
    assert.equal(issues.rowCount,0);
    assert.deepEqual(await imported(),before);
  }
  await verifyParticipation();
  const fixture=JSON.parse(readFileSync("data/source/scoreboards/paginated.json","utf8"));
  await call("create_season",[admin,9]);
  const participants=[];
  for(const [lane,,name] of fixture.rows){
    const playerId=await call("register_player",[admin,crypto.randomUUID(),name]);
    participants.push({playerId,lane:lane===9?1:2});
  }
  const startNight=async date=>{
    const id=crypto.randomUUID();
    await call("create_club_night",[keeper,id,date]);
    await call("update_setup",[keeper,id,0,JSON.stringify(participants),"manual","best",3,true,0,10]);
    await call("start_competition",[keeper,id,1]);
    return id;
  };
  const finalNight=await startNight("2028-01-06");
  const raw=Array.from({length:6},(_,i)=>Object.fromEntries(participants.map(({playerId},j)=>[playerId,String(fixture.rows[j][3][i])])));
  const matrix=reviewMatrix(mergePhotos({games:[]},raw,[{
    map:{lane:1,ids:[participants[0].playerId],numbers:[6]},
    monitor:{players:[{scores:[0]}]},
  }]),participants.map(p=>p.playerId));
  const results=standings([1,2].map(l=>participants.filter(p=>p.lane===l).map(p=>p.playerId)),matrix,{bestN:3,handicap:[0,10]});
  assert.equal(results.players[0].average,145);
  assert.equal(results.results[5].lanes[0].adjusted,490);
  assert.equal(results.results[5].lanes[1].adjusted,397);
  await call("save_game",[keeper,finalNight,2,1,JSON.stringify(matrix[0].map(e=>({...e,score:0})))]);
  const cmd=[keeper,finalNight,3,JSON.stringify(matrix)];
  const submit="submit_results";
  await reject(submit,[visitor,...cmd.slice(1)],denied);
  await reject(submit,[keeper,finalNight,2,cmd[3]],/Stale/);
  const savedBefore=await call("load_competition",[keeper,finalNight]);
  const baselineSnapshot=await snapshot();
  const absent=participants.map(({playerId})=>({playerId,didNotBowl:true}));
  for(const invalid of [[],[absent],[matrix[0].slice(1)],
    [[matrix[0][1],...matrix[0].slice(1)]],
    ...[{score:301},{score:1.5},{score:null},{didNotBowl:false},{score:0,didNotBowl:true},{}].map(fields=>
      [...matrix,[{playerId:participants[0].playerId,...fields},...matrix[0].slice(1)]])]){
    await assert.rejects(call(submit,[keeper,finalNight,3,JSON.stringify(invalid)]));
  }
  assert.deepEqual(await call("load_competition",[keeper,finalNight]),savedBefore);
  assert.deepEqual(await snapshot(),baselineSnapshot);
  await verifyParticipation();
  const receipt={players:7,games:6,scores:41};
  const concurrent=await Promise.allSettled([call(submit,cmd),call(submit,[outsider,...cmd.slice(1)],other)]);
  assert.equal(concurrent.filter(r=>r.status==="fulfilled").length,1);
  assert.match(concurrent.find(r=>r.status==="rejected").reason.message,/Stale/);
  const winningActor=concurrent[0].status==="fulfilled"?keeper:outsider;
  assert.deepEqual(await call(submit,[winningActor,...cmd.slice(1)]),receipt);
  await reject(submit,[winningActor,finalNight,3,JSON.stringify([matrix[0]])],/Stale/);
  const done=await call("load_competition",[outsider,finalNight]);
  assert.equal(done.state,"finalized");
  assert.equal(done.revision,4);
  const griffin=participants[0].playerId;
  assert.deepEqual(done.games[5].absent,[griffin]);
  assert.equal(done.games[5].scores.length,6);
  const after=await snapshot();
  const board=buildBoards(after).find(b=>b.season===9);
  assert.deepEqual(board.club,{games:41,pins:6081,high:219});
  assert.equal(board.nights,1);
  const row=board.players.find(p=>p.id===griffin);
  assert.equal(row.games,5);
  assert.equal(row.pins,725);
  const params=new URLSearchParams({season:"9",chart:"nights"});
  params.append("player",griffin);
  params.append("player",participants[1].playerId);
  const gameHistory=bowlingNights(after,params).rows.find(p=>p.id===griffin);
  assert.deepEqual(gameHistory.cells[5],[]);
  assert.equal(gameHistory.average,145);
  assert.equal(comparePlayers(after,params).rows.find(p=>p.id===griffin).average,145);
  assert.equal(buildTrends(after,params).series[0].points[0].value,145);
  const collisionNight=await startNight("2028-01-13");
  await sql("insert into bbb.bowling_sessions(id,season_id,session_date) values('collision006',9,'2028-01-13')");
  await reject(submit,[admin,collisionNight,2,cmd[3]],{code:"23505"});
  assert.equal((await call("load_competition",[keeper,collisionNight])).revision,2);
  const solo=await startNight("2028-01-20");
  assert.deepEqual(await call(submit,[admin,solo,2,JSON.stringify([[{playerId:griffin,score:0},...absent.slice(1)]])]),
    {players:1,games:1,scores:1});
  assert.equal((await call("load_competition",[keeper,solo])).games[0].scores[0].score,0);
  await verifyParticipation();
  // Independent synthetic roster. Late arrival, early departure, intermittent
  // gaps and simultaneous absences all use the same publication contract.
  const trial=crypto.randomUUID();
  const roster006=[];
  for (const name of ["Aster","Birch","Cypress","Dahlia","Elm"]) {
    const playerId=await call("register_player",[admin,crypto.randomUUID(),name]);
    roster006.push({playerId,lane:roster006.length<2?1:2});
  }
  await call("create_club_night",[keeper,trial,"2028-02-03"]);
  await call("update_setup",[keeper,trial,0,JSON.stringify(roster006),"manual","all",null,false,0,0]);
  await call("start_competition",[keeper,trial,1]);
  const trialScores=roster006.map(({playerId},j)=>({playerId,score:91+j}));
  for(let i=1;i<=5;i++) await call("save_game",[keeper,trial,i+1,i,JSON.stringify(trialScores)]);
  const reviewed=[[0],[0,2],[],[1,2,4]].map((missing,i)=>trialScores.map(({playerId,score},j)=>
    missing.includes(j)?{playerId,didNotBowl:true}:{playerId,score:score+i}));
  const shorter=[keeper,trial,7,JSON.stringify(reviewed)];
  await reject(submit,shorter,/Stale/);
  await reject(submit,[...shorter,6],/Stale/);
  await call("correct_game",[outsider,trial,7,5,JSON.stringify(trialScores.map(e=>({...e,score:121})))]);
  await reject(submit,[...shorter,5],/Stale/);
  shorter[2]=8;
  const beforeReduction=await call("load_competition",[keeper,trial]);
  assert.equal(beforeReduction.games.length,5);
  const malformed=structuredClone(reviewed);
  malformed.at(-1).pop();
  await reject(submit,[keeper,trial,8,JSON.stringify(malformed),5],/Invalid game/);
  assert.deepEqual(await call("load_competition",[keeper,trial]),beforeReduction);
  await verifyParticipation();
  for(let i=0;i<2;i++) assert.deepEqual(await call(submit,[...shorter,5]),{players:5,games:4,scores:14});
  await reject(submit,shorter,/Stale/);
  const trialPublished=await call("load_competition",[outsider,trial]);
  assert.equal(trialPublished.games.length,4);
  for(const [i,g] of trialPublished.games.entries()){
    assert.deepEqual(g.absent,reviewed[i].filter(e=>e.didNotBowl).map(e=>e.playerId).sort());
    assert.deepEqual(new Map(g.scores.map(e=>[e.playerId,e.score])),
      new Map(reviewed[i].filter(e=>"score" in e).map(e=>[e.playerId,e.score])));
  }
  await verifyParticipation();

  // Deliberate corruption stays in this disposable cluster and rolls back.
  await sql("begin");
  try {
    const sid="s9-2028-02-03";
    await sql("update bbb.game_scores set origin='workbook',worksheet='Synthetic',cell='Z1',player_id=$1 where session_id=$2 and game_number=1 and player_id=$3",
      [griffin,sid,roster006[1].playerId]);
    await sql("insert into bbb.game_scores(id,session_id,player_id,game_number,score,worksheet,cell) values('duplicate',$1,$2,1,123,'Synthetic','Z2')",[sid,griffin]);
    await sql("insert into bbb.competition_game_absences(night_id,game_number,player_id,confirmed_by) values($1,1,$2,$3),($4,1,$5,$3)",
      [trial,roster006[3].playerId,admin,collisionNight,griffin]);
    await sql("delete from bbb.game_scores where session_id=$1 and game_number=3",[sid]);
    await sql("insert into bbb.competition_draft_scores(night_id,game_number,player_id,score) values($1,1,$2,123)",[trial,roster006[1].playerId]);
    const [,findings]=await owner.query(read("verify-results.sql"));
    assert.deepEqual(new Set(findings.rows.map(r=>r.issue)),new Set([
      "invalid publication origin or session","nonparticipant","duplicate score or absence","score and absence",
      "incomplete game","missing or noncontiguous games","remaining draft","absence outside finalized night"
    ]));
  } finally { await sql("rollback"); }
  for(const change of [
    "grant execute on function bbb.finalize_competition(uuid,uuid,integer) to service_role",
    "grant execute on function bbb.submit_results(uuid,uuid,integer,jsonb,integer) to public",
    "alter function bbb.load_competition(uuid,uuid) reset search_path",
    "grant select(player_id) on bbb.competition_game_absences to authenticated",
    "alter table bbb.competition_game_absences disable row level security"
  ]){
    await sql("begin");
    try {
      await sql(change);
      const [rights]=await owner.query(read("verify-results.sql"));
      assert.ok(rights.rows.some(r=>!r.pass),change);
    } finally { await sql("rollback"); }
  }
  await verifyParticipation();
  console.log("006 atomic matrix, permissions, retries, publication and four history views passed.");
} finally {
  await Promise.all(clients.map(c=>c.end()));
  if (started) run("pg_ctl","-m","fast","-w","stop");
  rmSync(dir,{recursive:true});
}
