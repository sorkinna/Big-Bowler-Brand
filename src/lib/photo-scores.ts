import type { NightSnapshot } from "./competition.server";
import type { Cells } from "./score-review";

type Pin = number | null;
// Keep automatic expansion bounded for untrusted OCR. A page's column count
// does not limit the game numbers on later pages.
const maxUnobservedGames = 32;
const validGame = (n:Pin):n is number => n!==null && Number.isInteger(n) && n>0 && n<=32767;
export type Monitor = {
  lane: Pin;
  rangeStart: Pin;
  rangeEnd: Pin;
  games: { number: Pin; pins: Pin; handicap: Pin; total: Pin }[];
  pins: Pin;
  players: { name: string; scores: Pin[]; handicap: Pin; total: Pin }[];
  total: Pin;
  handicap: Pin;
  warnings: string[];
};
export type Scan = {
  monitors: Monitor[];
  aliases: Record<string,string>;
  usage: { input_tokens:number; output_tokens:number } | null;
};
type Roster = NightSnapshot["participants"];
export const keyFor = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g,"");
export type Mapping = { lane:number; ids:string[]; numbers:number[] };

export function canRemember(name:string,id:string,roster:Roster,aliases:Scan["aliases"]) {
  const key=keyFor(name);
  const player=roster.find(p=>p.playerId===id);
  return !!player && key.length>0 && key.length<=80 &&
    keyFor(player.displayName)!==key && !Object.hasOwn(aliases,key);
}

export function suggest(name:string, roster:Roster) {
  const k = keyFor(name);
  return k ? roster.filter(p=>keyFor(p.displayName).startsWith(k) || k.startsWith(keyFor(p.displayName))) : [];
}

export function matchMonitor(m:{players:{name:string}[];games:{number:Pin}[]}, roster:Roster, aliases:Scan["aliases"]):Mapping {
  const matches = m.players.map(({name})=>{
    const k = keyFor(name);
    const candidates = roster.filter(p=> k && (keyFor(p.displayName)===k ||
      (Object.hasOwn(aliases,k) && aliases[k]===p.playerId)));
    return candidates.length===1 ? candidates[0] : undefined;
  });
  const lanes = new Set(matches.flatMap(p=>p?[p.lane]:[]));
  return {
    lane: lanes.size===1 ? [...lanes][0] ?? 0 : 0,
    ids: matches.map(p=>p && matches.filter(x=>x===p).length===1 ? p.playerId : ""),
    numbers: m.games.map(g=>validGame(g.number) ? g.number : 0),
  };
}

const valid = (n:Pin|undefined):n is number=>n!=null && Number.isInteger(n) && n>=0 && n<=300;
function sum(values:Pin[]) {
  return values.length && values.every(v=>v!==null) ? values.reduce((a,b)=>a+b,0) : null;
}

export type PhotoSource = { monitor:Monitor; map:Mapping };

// Visible game labels and the scope of aggregate totals are independent.
export function photoChecks(sources:PhotoSource[],roster:Roster,cells:Cells[]) {
  const findings=new Map<string,number>();
  const checks:{label:string; status:"Passed"|"Unavailable"|"Failed"}[]=[];
  const seen=new Set<string>();
  function check(at:number,label:string,displayed:Pin,computed:Pin,bonus:Pin=0) {
    const key=JSON.stringify([label,displayed,computed,bonus]);
    if(seen.has(key))return;
    seen.add(key);
    const status=displayed===null || computed===null ? "Unavailable" :
      displayed===computed || (bonus!==null && displayed===computed+bonus) ? "Passed" : "Failed";
    checks.push({label,status});
    if(status==="Failed") findings.set(label+" · monitor "+displayed+", calculated "+computed,at);
  }
  function score(id:string,n:number):Pin{
    const text=cells[n-1]?.[id];
    if(text===null){
      const displayedZero=sources.some(({monitor,map})=>
        monitor.players[map.ids.indexOf(id)]?.scores[map.numbers.indexOf(n)]===0);
      return displayedZero?0:null;
    }
    return text && /^\d{1,3}$/.test(text) && +text<=300 ? +text : null;
  }
  for(const {monitor:m,map:{lane,ids,numbers}} of sources){
    const team=roster.filter(p=>p.lane===lane);
    const label="Lane "+lane;
    const {rangeStart:first,rangeEnd:last}=m;
    const covered=first!==null && last!==null && first>=1 && last>=first && last<=cells.length &&
      numbers.every(n=>n>=first && n<=last);
    const scope=covered ? Array.from({length:last-first+1},(_,i)=>first+i) : [];
    const group=first===last?"Game "+first:"Games "+first+"–"+last;
    const raw=(n:number)=>sum(team.map(p=>score(p.playerId,n)));
    const personal=ids.length===team.length ? sum(m.players.map(p=>p.handicap)) : null;
    for(const [j,g] of m.games.entries()){
      const n=numbers[j];
      const pins=raw(n);
      const context=label+" · Game "+n;
      const bonus=g.handicap??personal;
      check(n,context+" pins",g.pins,pins);
      const base=g.pins??pins;
      check(n,context+" adjusted",g.total,base===null||bonus===null?null:base+bonus);
    }
    if(covered){
      const calculated=sum(scope.map(raw));
      check(last,label+" · "+group+" pins",m.pins,calculated);
      const allowance=sum(scope.map(n=>{
        const amounts=new Set(sources.flatMap(s=>{
          if(s.map.lane!==lane || s.monitor.lane!==m.lane)return [];
          const hdcp=s.monitor.games[s.map.numbers.indexOf(n)]?.handicap;
          return hdcp==null?[]:[hdcp];
        }));
        return amounts.size===1?[...amounts][0]:null;
      }));
      check(last,label+" · "+group+" handicap",m.handicap,calculated===null?null:allowance);
      const bonus=m.handicap??allowance;
      const base=m.pins??calculated;
      check(last,label+" · "+group+" total",m.total,
        calculated===null||base===null||bonus===null?null:base+bonus);
      for(const [k,p] of m.players.entries()){
        const player=team.find(x=>x.playerId===ids[k]);
        if(player)check(last,player.displayName+" · "+group+" pins",p.total,
          sum(scope.map(n=>score(player.playerId,n))),p.handicap===null?null:p.handicap*scope.length);
      }
    }
    for(const w of m.warnings){
      if(/ambiguous|uncertain|unclear|obscured|blurr|cropped|illegible/i.test(w)
        && !/handicap|hdcp|totals?/i.test(w))
        findings.set(label+" · "+w,numbers[0]);
    }
  }
  return {checks,feedback:[...findings.keys()],findings};
}

export function reconcile(monitors:Monitor[], maps:Mapping[], roster:Roster, original:Cells[]) {
  return reconcileGroups(monitors.map(m=>groupObservations([m])[0]),maps,roster,original);
}

export function reconcileGroups(groups:LaneGroup[],maps:Mapping[],roster:Roster,original:Cells[]) {
  const sources=groups.flatMap((group,i)=>group.sources.map(source=>({
    monitor:source.monitor,
    map:{lane:maps[i].lane,ids:source.players.map(row=>maps[i].ids[row]),
      numbers:source.games.map(col=>maps[i].numbers[col])},
  })));
  const warnings = new Set<string>();
  const issues = new Set<string>();
  const physical = new Map<number,number>();
  const values = new Map<string,Set<string>>();
  const games = original.map(g=>({...g}));
  const seen = new Set<number>();
  let rangeEnd=0;
  groups.forEach((m,i)=>{
    const {ids,lane,numbers}=maps[i];
    const prefix = "Monitor "+(i+1)+" · ";
    for(const {monitor,games} of m.sources){
      monitor.warnings.forEach(w=>warnings.add(prefix+w));
      const {rangeStart:first,rangeEnd:last}=monitor;
      if(validGame(first) && validGame(last) && first<=last &&
        games.every(j=>numbers[j]>=first && numbers[j]<=last))rangeEnd=Math.max(rangeEnd,last);
    }
    if (!lane) issues.add(prefix+"Choose a BBB lane");
    if(m.lane!==null && lane){
      if(physical.has(m.lane) && physical.get(m.lane)!==lane) issues.add("Check physical lane "+m.lane);
      physical.set(m.lane,lane);
    }
    const expected = roster.filter(p=>p.lane===lane);
    const present = new Set<string>();
    for(const id of ids) {
      if(id==="-") continue;
      if(!expected.some(p=>p.playerId===id) || present.has(id)) issues.add(prefix+"Resolve each player once");
      present.add(id);
    }
    if(!present.size) issues.add(prefix+"Match at least one player");
    const missing = expected.filter(p=>!present.has(p.playerId));
    if(missing.length) warnings.add(prefix+"Missing "+missing.map(p=>p.displayName).join(", "));
    if(!numbers.every(validGame) || new Set(numbers).size!==numbers.length)
      issues.add(prefix+"Check game numbers");
    numbers.forEach(n=>{if(validGame(n)) seen.add(n);});
    m.players.forEach((p,k)=>{
      const id=ids[k];
      const label=prefix+(p.name||"Row "+(k+1));
      numbers.forEach((n,j)=>{
        const scores=m.observations[k][j];
        if(!scores.length){warnings.add(label+" · Game "+n+" unreadable or invalid");return;}
        if(!id||id==="-"||!expected.some(x=>x.playerId===id)) return;
        const key=n+":"+id;
        const options=values.get(key)??new Set<string>();
        for(const v of scores){
          if(options.has(String(v))) warnings.add("Repeated score · Game "+n+" · "+p.name);
          options.add(String(v));
        }
        values.set(key,options);
      });
    });
  });
  const missingLanes:number[]=[];
  for(const lane of [1,2]) {
    if(!maps.some(m=>m.lane===lane) && roster.some(p=>p.lane===lane&&!original.some(g=>g[p.playerId])))
      missingLanes.push(lane);
  }
  const last=Math.max(rangeEnd,...seen);
  const observedNew=[...seen].filter(n=>n>games.length).length;
  if(last-games.length-observedNew>maxUnobservedGames) issues.add("Check unusually high game numbers");
  if(!issues.size) while(games.length<last) games.push({});
  const conflicts:{game:number;id:string;options:string[]}[]=[];
  games.forEach((cells,i)=>{
    if(i<last&&!seen.has(i+1)) warnings.add("Game "+(i+1)+" missing from photos");
    for(const {playerId:id} of roster){
      const options=values.get((i+1)+":"+id);
      if(!options) continue;
      if(cells[id]===null){
        options.delete("0");
        options.add("absent");
      }else if(cells[id]) options.add(cells[id]);
      if(options.size>1) conflicts.push({game:i+1,id,options:[...options]});
      else cells[id]=options.has("absent")?null:[...options][0];
    }
  });
  const {checks,feedback}=photoChecks(sources,roster,games);
  return {games,sources,checks,feedback,conflicts,missingLanes,issues:[...issues],warnings:[...warnings]};
}

// A lane can have many pages. Build the confirmation grid once, retaining
// every source coordinate so overlaps (including disagreements) survive.
export function groupObservations(pages:Monitor[]) {
  const lanes=new Map<string,Monitor[]>();
  pages.forEach((page,i)=>{
    const key=page.lane===null?"unknown-"+i:String(page.lane);
    if(!lanes.has(key)) lanes.set(key,[]);
    lanes.get(key)!.push(page);
  });
  return [...lanes.values()].map(group=>{
    const rows=new Map<string,number>();
    const columns=new Map<number,number>();
    const names:string[]=[];
    const numbers:Pin[]=[];
    const ambiguous=new Set<string>();
    for(const page of group){
      const keys=page.players.map(p=>keyFor(p.name));
      for(const key of keys) if(!key || keys.indexOf(key)!==keys.lastIndexOf(key)) ambiguous.add(key);
    }
    const sources=group.map(monitor=>{
      const players=monitor.players.map(({name})=>{
        const key=keyFor(name);
        const found=rows.get(key);
        if(found!==undefined && !ambiguous.has(key))return found;
        const idx=names.push(name)-1;
        rows.set(key,idx);
        return idx;
      });
      const games=monitor.games.map(({number})=>{
        const reliable=number!==null && number>0 && monitor.games.filter(g=>g.number===number).length===1;
        if(reliable && columns.has(number))return columns.get(number)!;
        const idx=numbers.push(reliable?number:null)-1;
        if(reliable)columns.set(number,idx);
        return idx;
      });
      return {monitor,players,games};
    });
    const observations=names.map(()=>numbers.map(():number[]=>[]));
    for(const {monitor,players,games} of sources){
      players.forEach((row,i)=>games.forEach((column,j)=>{
        const value=monitor.players[i].scores[j];
        if(valid(value))observations[row][column].push(value);
      }));
    }
    return {lane:group[0].lane,players:names.map(name=>({name})),
      games:numbers.map(number=>({number})),sources,observations,ambiguous};
  });
}

export type LaneGroup=ReturnType<typeof groupObservations>[number];

export function matchGroup(group:LaneGroup,roster:Roster,aliases:Scan["aliases"],prior:PhotoSource[]=[]){
  const map=matchMonitor(group,roster,aliases);
  if(group.lane===null)return map;
  const sameLane=prior.filter(s=>s.monitor.lane===group.lane);
  const lanes=new Set(sameLane.map(s=>s.map.lane));
  if(lanes.size===1 && (!map.lane||lanes.has(map.lane))) map.lane=[...lanes][0];
  group.players.forEach(({name},i)=>{
    const key=keyFor(name);
    if(!key||group.ambiguous.has(key))return;
    const ids=new Set(sameLane.flatMap(({monitor,map})=>monitor.players.flatMap((p,j)=>
      keyFor(p.name)===key && map.ids[j]!=="-"?[map.ids[j]]:[])));
    if(ids.size===1){
      const id=[...ids][0];
      if(!map.ids.includes(id) && roster.some(p=>p.playerId===id && p.lane===map.lane))map.ids[i]=id;
    }
  });
  return map;
}
