import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Shuffle, Scale } from "lucide-react";
import { balanceEstimates, countingForTeams, recommendHandicap, projectedPins, randomTeams, validateTeams, type Teams } from "@/lib/competition";
import type { NightSnapshot, SetupOptions } from "@/lib/competition.server";
import { api, draftWriter, RequestError, requestId, type Run } from "./client";
import s from "./Competition.module.css";

type Props = {
  night: NightSnapshot; options: SetupOptions; run: Run;
  onCancel:()=>void; open: (id:string)=>Promise<void>; onPlayers:(players:SetupOptions["players"])=>void;
};
type Method = NightSnapshot["settings"]["assignment"];
const methods = { manual:"Manual", random:"Random", balanced:"Balanced" };
const lanes = [1,2] as const;
const number = (value: number) => value.toFixed(1);
const aliases = new Map([["nick","sorkin"],["ryan","powers"],["robert","rob"]]);
function canonical(name:string) {
  const key = name.trim().toLowerCase().replace(/\s+/g," ");
  return aliases.get(key) ?? key;
}

export default function NightSetup({night,options,run,open,onCancel,onPlayers}:Props) {
  const {players} = options;
  const {settings} = night;
  const editable = night.state === "setup";
  const [teams,setTeams] = useState<Teams>(()=>[
    night.participants.filter(p=>p.lane===1).map(p=>p.playerId),
    night.participants.filter(p=>p.lane===2).map(p=>p.playerId),
  ]);
  const [waiting,setWaiting] = useState(night.participants.filter(p=>p.lane===null).map(p=>p.playerId));
  const [method,setMethod] = useState<Method>(settings.assignment);
  const [preference,setPreference] = useState<number | undefined>(() => {
    const [a,b] = teams.map(t=>t.length);
    if (a !== b && Math.min(a,b)>0 && settings.bestN !== Math.min(a,b)) return settings.bestN ?? 0;
  });
  const best = editable ? countingForTeams(teams,preference) : settings.bestN ?? 0;
  const [enabled,setEnabled] = useState(settings.handicap !== null);
  const [pins,setPins] = useState((settings.handicap ?? [0,0]).map(String));

  const [registered,setRegistered] = useState("");
  const [name,setName] = useState("");
  const [playerKey,setPlayerKey] = useState(requestId);
  const ids = [...teams.flat(),...waiting];
  const estimates = new Map(players.flatMap(p=>p.average===null ? [] : [[p.id,p.average] as const]));
  const uneven = teams[0].length !== teams[1].length;
  const cardRows = Math.max(teams[0].length,teams[1].length) + (enabled ? 3 : 2);
  const smaller = Math.min(teams[0].length,teams[1].length);
  const allowances = enabled ? pins.map(x=>x==="" ? NaN : Number(x)) : [0,0];
  const pinsValid = allowances.every(n=>Number.isInteger(n) && n>=0 && n<=300);
  const invalid = !pinsValid ? "Use 0–300 whole handicap pins per lane."
    : best>smaller ? "Choose a smaller N or move players." : "";
  const missing = ids.length<2 ? "Select at least two players." : waiting.length ?
    "Assign everyone to a lane." : !smaller ? "Each lane needs a player." : "";
  const duplicate = players.find(p=>canonical(p.displayName)===canonical(name));
  const byId = new Map(players.map(p=>[p.id,p]));
  const labels = new Map(players.map(p=>[p.id,players.filter(q=>q.displayName===p.displayName).length>1 ?
    p.displayName+" · "+p.id.slice(-4) : p.displayName]));

  const raw = teams.map(members => projectedPins(members,estimates,best || undefined));
  const available = smaller>0 && ids.every(id=>estimates.has(id));
  const suggested = available ? recommendHandicap(raw[0],raw[1]) : [0,0];
  const roster = ids.map(playerId=>({playerId,lane:teams[0].includes(playerId)?1:teams[1].includes(playerId)?2:null}));
  const snapshot = JSON.stringify({
    roster,method,mode:best?"best":"all",take_n:best || null,
    enabled,pins1:allowances[0],pins2:allowances[1],
  });
  const [writer] = useState(()=>draftWriter(night.id,night.revision,snapshot));
  const [saved,setSaved] = useState(snapshot);
  const [saving,setSaving] = useState(false);
  const [problem,setProblem] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closing = useRef(false);
  const dirty = editable && (snapshot!==saved || saving || !!invalid);

  useEffect(()=>{
    if (!dirty || invalid || saving || problem || closing.current) return;
    timer.current = setTimeout(async()=>{
      setSaving(true);
      try {
        await writer.save(snapshot);
        setSaved(snapshot);
      } catch (error) {
        setProblem(error instanceof RequestError && error.status===409 ?
          "Someone else changed this night. Reload before editing." : "Draft save unconfirmed. Reload or retry.");
      } finally {
        setSaving(false);
      }
    },650);
    return ()=>clearTimeout(timer.current);
  },[dirty,invalid,saving,problem,snapshot,writer]);

  function replaceTeams(next:Teams) {
    setTeams(next);
    const [a,b] = next.map(lane=>lane.length);
    if (a===b || !a || !b) setPreference(undefined);
    else if (preference !== undefined) setPreference(Math.min(preference,a,b));
  }

  function assign(id:string, lane?:1|2) {
    const next:Teams = [teams[0].filter(p=>p!==id),teams[1].filter(p=>p!==id)];
    if (lane) next[lane-1].push(id);
    replaceTeams(next);
    setWaiting(waiting.filter(p=>p!==id));
    setMethod("manual");
  }

  function generate(next:Method) {
    if (next!=="manual") {
      const n = ids.length % 2 ? preference ?? Math.floor(ids.length/2) : 0;
      replaceTeams(next==="random" ? randomTeams(ids) : balanceEstimates(ids,estimates,n || undefined));
      setWaiting([]);
    }
    setMethod(next);
  }

  function finish(cancel = false) {
    if (closing.current || (!cancel && (missing || invalid || problem))) return;
    if (cancel && !confirm("Cancel this night? This cannot be undone.")) return;
    closing.current = true;
    clearTimeout(timer.current);
    run(async()=>{
      try {
        if (cancel) {
          await writer.cancel();
          onCancel();
        } else {
          validateTeams(ids,teams,{bestN:best || undefined,handicap:[allowances[0],allowances[1]]});
          await writer.start(snapshot);
          await open(night.id);
        }
      } finally {
        closing.current = false;
      }
    });
  }

  return <section data-unsaved={dirty || undefined}>
    {editable ? <>
      <h2>Attendance · {ids.length}</h2>
      <div className={s.people}>
        {players.map(p=><button key={p.id} aria-pressed={ids.includes(p.id)}
          onClick={()=>assign(p.id,ids.includes(p.id)?undefined:teams[0].length<=teams[1].length?1:2)}>
          {ids.includes(p.id) && <Check size={15} aria-hidden/>}{labels.get(p.id)}
        </button>)}
      </div>
    </> : <p>Teams and scoring rules locked.</p>}
    {options.admin && night.state==="setup" && <details><summary>Register a player</summary>
        <form onSubmit={e=>{
          e.preventDefault();
          if (!name.trim() || (duplicate && !confirm("Register a separate player named "+name.trim()+"?"))) return;
          const form = e.currentTarget;
          run(async()=>{
            const id = await api<string>("players/"+playerKey,"PUT",{name:name.trim()});
            const updated = await api<SetupOptions>("options");
            onPlayers(updated.players);
            assign(id,teams[0].length<=teams[1].length?1:2);
            setRegistered(name.trim());
            setName(""); setPlayerKey(requestId());
            form.closest("details")?.removeAttribute("open");
          });
        }}>
          <div className={s.row}><label>Display name<input value={name} maxLength={80} required
            onChange={e=>setName(e.target.value)}/></label><button disabled={!name.trim()}>Add player</button></div>
          {duplicate && <p role="alert">Possible match: {duplicate.displayName}. Check attendance first.</p>}
        </form>
      </details>}
    {registered && <p role="status">{registered} registered.</p>}
    {editable && <>
      <h2>Teams</h2>
      <div className={s.methods}>
        {(Object.keys(methods) as Method[]).map(m=><button key={m}
          disabled={m!=="manual" && (ids.length<2 || (m==="balanced" &&
            (ids.length>22 || best>Math.floor(ids.length/2) || ids.some(id=>!estimates.has(id)))))}
          onClick={()=>generate(m)} aria-pressed={m===method}>
          {m==="random"?<Shuffle size={15}/>:m==="balanced"?<Scale size={15}/>:null}{methods[m]}
        </button>)}
      </div>
      {waiting.map(id=><div className={s.line} key={id}>{labels.get(id)}
        {lanes.map(lane=><button key={lane} onClick={()=>assign(id,lane)}>Lane {lane}</button>)}</div>)}
    </>}

    <div className={s.lanes}>
      {lanes.map(lane=>{
        const index = lane-1, members = teams[index], other = lane===1 ? 2 : 1;
        const known = !invalid && members.length && members.every(id=>estimates.has(id));
        return <section key={lane} style={{gridRow: `span ${cardRows}`}}>
          <h3>Lane {lane}</h3>
          {members.map(id=>{
            const p = byId.get(id);
            const content = <span>{labels.get(id) ?? night.participants.find(x=>x.playerId===id)?.displayName}
              <small>{p?.average==null?"—":number(p.average)+(p.provisional?" est.":" avg.")}</small></span>;
            return editable ? <button key={id} aria-label={"Move "+labels.get(id)+" to Lane "+other}
              onClick={()=>assign(id,other)}>{content}{lane===1?<ArrowRight size={17}/>:<ArrowLeft size={17}/>}</button>
              : <div className={s.player} key={id}>{content}</div>;
          })}
          {enabled && <div className={s.handicap}>
            Handicap
            {allowances[index]>0 ? <strong>+{allowances[index]}</strong> : <span>—</span>}
          </div>}
          <div className={s.total}>
            {known ? number(raw[index]+allowances[index]) : "—"}
            <small>Projected pins</small>
          </div>
        </section>;
      })}
    </div>
    {ids.some(id=>byId.get(id)?.provisional) && <small>Est. = club average</small>}

    <h2>Scoring</h2>
    {editable ? <>
      {uneven && smaller>0 ? <label>Count
        <select value={best} onChange={e=>setPreference(Number(e.target.value))}>
          <option value={0}>All scores</option>
          {Array.from({length:smaller},(_,i)=><option key={i} value={i+1}>Best {i+1} per lane</option>)}
        </select>
      </label> : <p>All scores count</p>}
      {available && <p>Suggested handicap · {suggested[0] || suggested[1] ?
        "Lane "+(suggested[0]?1:2)+" +"+Math.max(...suggested) : "None"}</p>}
      <div className={s.methods} role="group" aria-label="Handicap">
        <button disabled={!available || !Math.max(...suggested)}
          onClick={()=>{setEnabled(true);setPins(suggested.map(String));}}>Apply</button>
        <button aria-pressed={!enabled} onClick={()=>setEnabled(false)}>None</button>
        <button aria-expanded={enabled} onClick={()=>setEnabled(true)}>Custom</button>
      </div>
      {enabled && <div className={s.row}>{lanes.map(lane=><label key={lane}>Lane {lane} · pins/game
        <input type="number" inputMode="numeric" min="0" max="300" step="1" value={pins[lane-1]}
          onChange={e=>setPins(pins.map((p,i)=>i===lane-1?e.target.value:p))}/>
      </label>)}</div>}
      <p role="status">{problem || invalid || (dirty?"Saving…":missing || "Draft saved")}</p>
      {problem && <div className={s.row}>
        <button onClick={()=>run(()=>open(night.id))}>Reload night</button>
        <button onClick={()=>setProblem("")}>Retry save</button>
      </div>}
      <button className={s.primary} disabled={!!(missing || invalid || problem)}
        onClick={()=>finish()}>Start Bowling</button>
    </> : <p>{methods[method]} teams · {best ? "Best "+best+" per lane" : "All scores"} · {enabled ?
      "Handicap per game: Lane 1 +"+pins[0]+", Lane 2 +"+pins[1] : "Handicap off"}</p>}
    {options.admin && (editable || night.state==="in_progress") &&
      <button className={s.danger} onClick={()=>finish(true)}>Cancel night</button>}
  </section>;
}
