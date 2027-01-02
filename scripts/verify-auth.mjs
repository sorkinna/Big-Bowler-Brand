import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server.js";

// Run actual route handlers and SDKs under Node 24 without a Next bundler or network.
registerHooks({
  resolve(specifier, context, next) {
    const imports = {
      "server-only": "data:text/javascript,export{}",
      "next/server": "next/server.js",
      "./vision.server": "./vision.server.ts",
      "./recap": "./recap.ts",
      "./competition": "./competition.ts",
      "./auth.server": "./auth.server.ts",
      "./supabase.server": "./supabase.server.ts",
    };
    if (specifier === "@/lib/photos.server") {
      return { shortCircuit:true,url:new URL("../src/lib/photos.server.ts",import.meta.url).href };
    }
    if (specifier === "@/lib/competition.server") {
      return { shortCircuit: true, url: new URL("../src/lib/competition.server.ts", import.meta.url).href };
    }
    if (specifier === "@/lib/auth.server") {
      return { shortCircuit: true, url: new URL("../src/lib/auth.server.ts", import.meta.url).href };
    }
    return next(imports[specifier] ?? specifier, context);
  },
});
const project = "https://mock-bbb.supabase.co";
const publishable = "sb_publishable_mock";
const secret = "sb_secret_mock";
Object.assign(process.env, {
  NODE_ENV: "production", BBB_SUPABASE_URL: project,
  BBB_SUPABASE_PUBLISHABLE_KEY: publishable, BBB_SUPABASE_SECRET_KEY: secret,
});
const user = { id: "03097223-373e-41b0-a011-2265fd138eee", user_metadata: { role: "administrator" } };
let role = null, revoked = false, refreshes = 0, logouts = 0, lookups = 0;
const session = { access_token: "mock-access", refresh_token: "mock-refresh", token_type: "bearer", user };
let writes = 0;
const keeperId = crypto.randomUUID();
let testingSetup = false;
let historyReads=0, listReads=0, userReads=0, denyList=false;
let photoNight=false;
const rpcCalls = [];
const rosterFixture = {
  players:[{id:"a",displayName:"Alice"},{id:"b",displayName:"Bob"},{id:"c",displayName:"Chris"}],
  sessions:[],gameScores:[{playerId:"a",score:120},{playerId:"b",score:170}],
};
const competition = { id:crypto.randomUUID(),season:6,date:"2027-11-11",revision:3,state:"in_progress",isScorekeeper:true };
const savedNight = {
  ...competition, state:"finalized",revision:4,
  settings:{assignment:"balanced",counting:"best",bestN:1,handicap:[10,0]},
  participants:[{playerId:"a",displayName:"A",lane:1},{playerId:"b",displayName:"B",lane:1},
    {playerId:"c",displayName:"C",lane:2}],
  games:[{gameNumber:1,scores:[{playerId:"a",score:0},{playerId:"b",score:140},{playerId:"c",score:150}]}],
};
globalThis.fetch = async (url, init) => {
  const endpoint = new URL(url);
  const headers = new Headers(init.headers);
  if(photoNight && endpoint.origin==="https://api.openai.com"){
    assert.equal(headers.get("authorization"),"Bearer mock-only");
    const monitor={rangeStart:1,rangeEnd:1,lane:17,games:[{number:1,pins:0,handicap:0,total:0}],
      players:[{name:"A",scores:[0],handicap:null,total:0}],pins:0,total:0,handicap:0,warnings:[]};
    return Response.json({status:"completed",output:[{type:"message",
      content:[{type:"output_text",text:JSON.stringify({monitors:[monitor]})}]}]});
  }
  assert.equal(endpoint.origin, project);
  if (endpoint.pathname.startsWith("/rest/v1/rpc/")) {
    assert.equal(headers.get("apikey"), secret);
    assert.equal(headers.get("content-profile"), "bbb");
    if (endpoint.pathname.endsWith("/history_snapshot")) {
      historyReads++;
      return Response.json(testingSetup ? rosterFixture : {players:[],sessions:[],gameScores:[]});
    }
    if (endpoint.pathname.endsWith("/list_resumable_competitions")) {
      assert.deepEqual(JSON.parse(init.body),{actor:user.id});
      listReads++;
      if (denyList) return Response.json({code:"42501"},{status:403});
      return Response.json([competition]);
    }
    if (endpoint.pathname.endsWith("/load_competition")) {
      const args = JSON.parse(init.body);
      assert.equal(args.actor,user.id);
      if (args.night !== competition.id) return Response.json({code:"42501",message:"private"},{status:403});
      return Response.json(photoNight?{...savedNight,state:"in_progress"}:savedNight);
    }
    if (testingSetup) {
      const args = JSON.parse(init.body);
      assert.equal(args.actor,user.id);
      rpcCalls.push([endpoint.pathname.split("/").pop(),args]);
      if(endpoint.pathname.endsWith("/roster_aliases")) return Response.json({ace:"a"});
      if (args.expected === 99) return Response.json({code:"P0001",message:"Stale revision"},{status:400});
      return Response.json(args.request_id ? "player-"+args.request_id : 1);
    }
    assert.equal(endpoint.pathname, "/rest/v1/rpc/create_season");
    assert.deepEqual(JSON.parse(init.body), {actor:user.id,season:6});
    writes++;
    return Response.json(6);
  }
  if (endpoint.pathname === "/rest/v1/seasons") return Response.json([{id:6},{id:5}]);
  if (endpoint.pathname === "/rest/v1/accounts") {
    if (endpoint.searchParams.get("select")==="user_id,player_id") {
      assert.equal(role,"administrator");
      return Response.json([{user_id:user.id,player_id:null},{user_id:keeperId,player_id:"a"}]);
    }
    lookups++;
    assert.equal(headers.get("apikey"), secret);
    assert.equal(headers.get("accept-profile"), "bbb");
    assert.equal(endpoint.searchParams.get("user_id"), "eq." + user.id);
    assert.equal(init.method, "GET");
    if (role === "error") return Response.json({message:"invalid"}, {status:403});
    return Response.json(role ? [{role, player_id:null}] : []);
  }
  assert.equal(headers.get("apikey"), publishable);
  switch (endpoint.pathname) {
    case "/auth/v1/token": {
      const refresh = endpoint.searchParams.get("grant_type") === "refresh_token";
      if (refresh) {
        assert.equal(JSON.parse(init.body).refresh_token, session.refresh_token);
        refreshes++;
      } else if (JSON.parse(init.body).password !== "sample") {
        return Response.json({message:"invalid"}, {status:400});
      }
      return Response.json({ ...session, expires_in: refresh ? 3600 : 1 });
    }
    case "/auth/v1/user":
      userReads++;
      assert.equal(headers.get("authorization"), "Bearer mock-access");
      return revoked ? Response.json({message:"expired"}, {status:401}) : Response.json(user);
    case "/auth/v1/logout":
      assert.equal(endpoint.searchParams.get("scope"), "local");
      logouts++;
      return new Response(null, {status:204});
    default: throw new Error("Unexpected SDK request");
  }
};
const { createAuth, canKeepScore } = await import("../src/lib/auth.server.ts");
const { runCompetitionCommand, listResumableCompetitions, loadCompetition } = await import("../src/lib/competition.server.ts");
const { loadSupabaseHistory } = await import("../src/lib/supabase.server.ts");
assert.deepEqual(await loadSupabaseHistory(), {players:[],sessions:[],gameScores:[]});
const { GET, POST } = await import("../src/app/api/auth/route.ts");
const origin = "https://club.example";
let cookie = "";
const request = (body, source = origin) => new NextRequest("http://127.0.0.1:3000/api/auth", {
  method: body ? "POST" : "GET", headers: { host:"club.example", origin:source, cookie, "content-type":"application/json" },
  body: JSON.stringify(body),
});
const credentials = {action:"login",email:"test@example.org",password:"sample"};
const guard = permission => createAuth(request()).authorize(permission);
process.env.BBB_HISTORY_PROVIDER = "supabase";
assert.equal((await listResumableCompetitions(request())).status,401);
assert.equal((await guard("member")).status, 401);
assert.equal((await POST(request(credentials, "https://elsewhere.example"))).status, 403);
assert.equal((await POST(request({...credentials, password:"wrong"}))).status, 401);
const login = await POST(request(credentials));
assert.equal(login.status, 200);
assert.deepEqual(await login.json(), {ok:true});
function accept(response) {
  assert.match(response.headers.get("cache-control"), /no-store/);
  const item = response.cookies.get("__Host-bbb-auth");
  assert.ok(item?.secure && item.httpOnly && item.sameSite === "lax" && item.path === "/");
  cookie = item.name + "=" + item.value;
}
accept(login);
const visitor = await GET(request());
assert.deepEqual(await visitor.json(), {signedIn:true,role:"visitor"});
assert.equal(refreshes, 1);
accept(visitor);
assert.equal((await guard("member")).status, 403);
assert.equal((await loadCompetition(request(),competition.id)).status,403);
role = "member";
assert.deepEqual(await (await listResumableCompetitions(request())).json(),{result:[competition]});
const denied = await loadCompetition(request(),crypto.randomUUID());
assert.equal(denied.status,403);
assert.deepEqual(await denied.json(),{error:"Access denied"});
const detail = await loadCompetition(request(),competition.id);
assert.match(detail.headers.get("cache-control"),/no-store/);
const { result } = await detail.json();
assert.deepEqual(result.games,savedNight.games);
assert.deepEqual(result.standings.totals,[150,150]);
assert.equal(result.standings.winner,null);
assert.equal(result.recap.total,290);
assert.equal(result.recap.players.length,3);
assert.equal(result.standings.players[0].average,0);
assert.equal((await guard("administrator")).status, 403);
const createSeason = () => runCompetitionCommand(request({}),"create_season",{actor:"fake",season:6});
process.env.BBB_HISTORY_PROVIDER = "json";
assert.equal((await createSeason()).status,503);
process.env.BBB_HISTORY_PROVIDER = "supabase";
assert.equal((await createSeason()).status,403);
assert.equal(writes,0);
const member = await guard("member");
const night = {scorekeeperId:user.id,state:"in_progress"};
assert.equal(canKeepScore(member, night), true);
assert.equal(canKeepScore(member, {...night,state:"finalized"}), false);
role = "administrator";
const admin = await guard("administrator");
assert.equal(admin.userId, user.id);
assert.equal((await createSeason()).status,200);
assert.equal(writes,1);
assert.equal(canKeepScore(admin, {...night,scorekeeperId:"someone-else"}), true);
// Exercise the actual narrow Route Handlers against the mock service.
testingSetup = true;
const routes = await import("../src/app/api/competition/[...path]/route.ts");
const route = (path,method="GET",body,source=origin) => routes[method](
  new NextRequest(origin+"/api/competition/"+path,{
    method,headers:{host:"club.example",origin:source,cookie,"content-type":"application/json"},
    body:JSON.stringify(body),
  }),{params:Promise.resolve({path:path.split("/")})});
const path = "nights/"+competition.id;
const create = {date:"2027-11-11"};
const setup = {expected:0,roster:savedNight.participants.map(({playerId,lane})=>({playerId,lane})),
  method:"balanced",mode:"best",take_n:1,enabled:true,pins1:10,pins2:0};
role = null;
assert.equal((await route("options")).status,403);
const privateReads=historyReads+listReads;
assert.equal((await route("landing")).status,403);
assert.equal(historyReads+listReads,privateReads);
assert.equal((await route(path,"PUT",create)).status,403);
role = "member";
assert.equal((await route("players/"+competition.id,"PUT",{name:"New"})).status,403);
assert.equal((await route(path+"/cancel","POST",{expected:0})).status,403);
assert.equal((await (await route("options")).json()).result.keepers,undefined);
role = "administrator";
const options = (await (await route("options")).json()).result;
assert.equal(options.admin,true);
const counts=()=>[userReads,lookups,historyReads,listReads];
const beforeLanding=counts();
const landing=await route("landing");
assert.deepEqual(counts(),beforeLanding.map(n=>n+1));
assert.match(landing.headers.get("cache-control"),/private, no-store/);
assert.deepEqual(await landing.json(),{result:{options,nights:[competition]}});
denyList=true;
assert.equal((await route("landing")).status,403);
denyList=false;
assert.equal(options.seasons,undefined);
assert.equal(options.players[2].average,145);
assert.equal(options.players[2].provisional,true);
assert.doesNotMatch(JSON.stringify(options),new RegExp(user.id+"|"+keeperId+"|"+secret+"|gameScores"));
assert.equal((await route(path,"PUT",create,"https://wrong.example")).status,403);
assert.equal((await route(path,"PUT",{...create,date:"2027-02-29"})).status,400);
assert.equal((await route(path,"PUT",{...create,actor:user.id})).status,400);
assert.equal((await route(path,"PUT",{...create,keeper:keeperId})).status,400);
assert.equal((await route(path,"PUT","x".repeat(17000))).status,413);
for (const invalid of [{role:"administrator"},{take_n:2},{pins2:301},{pins1:1.5},{enabled:false},
  {roster:[...setup.roster,setup.roster[0]]},{method:"rating"}]) {
  assert.equal((await route(path+"/setup","PUT",{...setup,...invalid})).status,400);
}
assert.equal((await route(path+"/finalize","POST",{expected:0})).status,400);
assert.equal(rpcCalls.length,0);
assert.equal((await route("seasons","PUT",{season:7})).status,400);
assert.equal((await route("players/"+competition.id,"PUT",{name:" New "})).status,200);
assert.equal((await route(path,"PUT",{...create,season:5})).status,400);
assert.equal((await route(path+"/reassign","POST",{expected:0,keeper:"self"})).status,400);
assert.equal((await route(path+"/cancel","POST",{expected:1})).status,200);
role = "member";
assert.equal((await route(path,"PUT",create)).status,200);
assert.deepEqual(rpcCalls.at(-1)[1],{night:competition.id,local_date:create.date,actor:user.id});
assert.equal((await route(path+"/setup","PUT",{...setup,roster:[setup.roster[0],setup.roster[2]]})).status,400);
assert.equal((await route(path+"/setup","PUT",setup)).status,200);
assert.equal((await route(path+"/start","POST",{expected:1})).status,200);
assert.equal((await route(path+"/start","POST",{expected:99})).status,409);
assert.deepEqual(rpcCalls.map(([fn])=>fn),["register_player","cancel_competition","create_club_night","update_setup","start_competition","start_competition"]);
assert.deepEqual((await (await route("nights")).json()).result,[competition]);
assert.equal((await route(path)).status,200);
const gamePath = path+"/games/1";
const submission = {expected:3,mode:"save",scores:savedNight.games[0].scores};
role = null;
assert.equal((await route(gamePath,"PUT",submission)).status,403);
role = "member";
assert.equal((await route(gamePath,"PUT",submission,"https://wrong.example")).status,403);
for (const patch of [{actor:user.id},{mode:"finalize"},{scores:[]},
  {scores:[...submission.scores,submission.scores[0]]},
  ...[null,"",1.5,-1,301].map(score=>({scores:[{playerId:"a",score},submission.scores[1]]}))]) {
  assert.equal((await route(gamePath,"PUT",{...submission,...patch})).status,400);
}
for (const mode of ["save","correct"]) {
  assert.equal((await route(gamePath,"PUT",{...submission,mode})).status,200);
  assert.deepEqual(rpcCalls.at(-1),[mode+"_game",{night:competition.id,actor:user.id,
    expected:3,game:1,scores:submission.scores}]);
}
assert.equal((await route(gamePath,"PUT",{...submission,expected:99})).status,409);
const submitPath=path+"/submit";
const results={expected:3,games:[[{playerId:"a",score:0},{playerId:"b",didNotBowl:true}]]};
role=null;
assert.equal((await route(submitPath,"POST",results)).status,403);
role="member";
assert.equal((await route(submitPath,"POST",results,"https://wrong.example")).status,403);
for(const patch of [{actor:user.id},{games:[]},{games:[[results.games[0][0],results.games[0][0]]]},
  ...[{score:null},{score:301},{score:1.25},{score:1,didNotBowl:true},{didNotBowl:false},{}].map(e=>
    ({games:[[{playerId:"a",...e},results.games[0][1]]]}))]){
  assert.equal((await route(submitPath,"POST",{...results,...patch})).status,400);
}
assert.equal((await route(submitPath,"POST",results)).status,200);
assert.deepEqual(rpcCalls.at(-1),["submit_results",{actor:user.id,night:competition.id,...results}]);
assert.equal((await route(submitPath,"POST",{...results,expected:99})).status,409);
// The authenticated route must preserve participation independently for every game.
for (const confirmed_draft_games of [true,1,2.5,32768])
  assert.equal((await route(submitPath,"POST",{...results,confirmed_draft_games})).status,400);
const shorter={...results,confirmed_draft_games:4};
assert.equal((await route(submitPath,"POST",shorter)).status,200);
assert.deepEqual(rpcCalls.at(-1),["submit_results",{actor:user.id,night:competition.id,...shorter}]);
const varied={expected:7,games:[
  [null,137,182,119],
  [109,null,null,217],
  [183,114,201,null],
  [174,195,null,null],
  [151,192,175,null],
].map(game=>game.map((score,i)=>({
  playerId:"guest-"+i,...(score===null?{didNotBowl:true}:{score}),
})))};
assert.equal((await route(submitPath,"POST",varied)).status,200);
assert.deepEqual(rpcCalls.at(-1),["submit_results",{actor:user.id,night:competition.id,...varied}]);
const missing=structuredClone(varied);
delete missing.games[1][1].didNotBowl;
assert.equal((await route(submitPath,"POST",missing)).status,400);
const photoPath=path+"/photos";
const upload={images:["bogus"]};
role=null;
assert.equal((await route(photoPath,"POST",upload)).status,403);
role="member";
assert.equal((await route(photoPath,"POST",upload)).status,403);
photoNight=true;
delete process.env.OPENAI_API_KEY;
assert.equal((await route(photoPath,"POST",upload)).status,503);
process.env.OPENAI_API_KEY="mock-only";
assert.equal((await route(photoPath,"POST",upload,"https://wrong.example")).status,403);
assert.equal((await route(photoPath,"POST",{...upload,actor:user.id})).status,400);
assert.equal((await route(path+"/alias","POST",{label:"xyz",player:"outside"})).status,400);
const {default:sharp}=await import("sharp");
const jpeg=await sharp({create:{width:180,height:180,channels:3,background:"black"}}).jpeg().toBuffer();
const scanned=await route(photoPath,"POST",{images:[jpeg.toString("base64")]});
assert.equal(scanned.status,200);
const scanReply=await scanned.json();
assert.deepEqual(scanReply.result.aliases,{ace:"a"});
assert.equal(scanReply.result.monitors[0].players[0].scores[0],0);
assert.doesNotMatch(JSON.stringify(scanReply),/mock-only|actor|base64/);
assert.equal((await route(path+"/alias","POST",{label:"ace",player:"a"})).status,200);
assert.deepEqual(rpcCalls.at(-1),["confirm_scoreboard_alias",{night:competition.id,actor:user.id,label:"ace",player:"a"}]);
for(let i=0;i<11;i++) assert.equal((await route(photoPath,"POST",upload)).status,400);
assert.equal((await route(photoPath,"POST",upload)).status,429);
testingSetup = false;
role = "error";
assert.equal((await GET(request())).status, 503);
revoked = true;
const before = lookups;
assert.equal((await guard("administrator")).status, 401);
assert.equal(lookups, before);
revoked = false;
const logout = await POST(request({action:"logout"}));
assert.equal(logout.status, 200);
assert.equal(logouts, 1);
assert.equal(logout.cookies.get("__Host-bbb-auth").maxAge, 0);

const sql = readFileSync("db/bbb/migrations/002_accounts.sql","utf8");
assert.match(sql, /create table bbb\.accounts/);
assert.match(sql, /enable row level security/);
assert.deepEqual(sql.match(/^grant .*$/gm), ["grant select on table bbb.accounts to service_role;"]);
assert.doesNotMatch(sql.replace(/--.*/g, ""), /\b(public|auth|survivor)\./i);
assert.match(readFileSync("src/lib/supabase.server.ts","utf8"), /import "server-only"/);
console.log("Mock Auth, session refresh, BBB permissions, local logout and SQL scope checks passed.");
