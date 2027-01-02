"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { NightSnapshot, Landing } from "@/lib/competition.server";
import type { Receipt } from "@/lib/score-review";
import CompletedNight from "./CompletedNight";
import type { RecapNight } from "@/lib/recap";
import ActiveNight from "./ActiveNight";
import NightSetup from "./NightSetup";
import { api, requestId, RequestError, type Run } from "./client";
import s from "./Competition.module.css";

const dateLabel = (date: string) => new Date(date).toLocaleDateString("en-US", {
  timeZone:"UTC", month:"short", day:"numeric", year:"numeric",
});
const stateLabels = { setup:"Setup", in_progress:"In progress", cancelled:"Cancelled", finalized:"Finalized" };
export default function Competition() {
  const [landing,setLanding] = useState<Landing>();
  const options = landing?.options;
  const nights = landing?.nights ?? [];
  const [opening,setOpening] = useState<string>();
  const [night,setNight] = useState<NightSnapshot>();
  const [editor,setEditor] = useState(0);
  const [receipt,setReceipt]=useState<Receipt>();
  const [creating,setCreating] = useState(false);
  const [error,setError] = useState<RequestError>();
  const [busy,setBusy] = useState(false);
  const pending = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const [reload,setReload] = useState(0);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await api<Landing>("landing");
        if (active) setLanding(data);
      } catch (e) {
        if (active) setError(failure(e));
      }
    }
    // Skip a discarded mount during development Strict Mode effect replay.
    queueMicrotask(() => { if (active) void init(); });
    return () => { active = false; };
  }, [reload]);

  function failure(e: unknown) {
    return e instanceof RequestError ? e : new RequestError(503,"Connection interrupted. Try again.");
  }

  const run: Run = async task => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try { await task(); }
    catch (e) {
      setError(failure(e));
      root.current?.closest("dialog")?.scrollTo(0,0);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  function home(force = false) {
    if (!force && !confirmLeave(root.current)) return;
    setError(undefined);
    setNight(undefined);
    setReceipt(undefined);
    setLanding(undefined);
    setCreating(false);
    setReload(v=>v+1);
    root.current?.closest("dialog")?.scrollTo(0,0);
  }

  async function open(id: string) {
    setOpening(id);
    const current = await api<NightSnapshot>("nights/"+id).finally(()=>setOpening(undefined));
    setNight(current);
    setReceipt(undefined);
    setEditor(v=>v+1);
    setCreating(false);
    root.current?.closest("dialog")?.scrollTo(0,0);
  }

  if (error?.status === 401) return <div className={s.terminal}>
    <p>Sign in to manage a bowling night.</p><Link className={s.primary} href="/login">Club sign in</Link>
  </div>;
  if (error?.status === 403) return <div className={s.terminal}>
    <p>Club membership is required.</p>
    <button onClick={()=>home()}>Check access</button> <Link href="/login">Switch account</Link>
  </div>;

  return <div className={s.terminal} ref={root} aria-busy={busy}>
    {error && <div role="alert" className={s.notice}>{error.message}{" "}
      <button onClick={()=>home()}>Reload nights</button></div>}
    {!options ? !error && <div className={s.loading}>
        <div role="status">Loading nights…</div>
        <div aria-hidden="true"/>
      </div> :
      <fieldset disabled={busy} data-pending={busy || undefined}>
        {(night || creating) && <button className={s.back} onClick={()=>home()}>← Bowling nights</button>}
        {night ? <>
          <div className={s.line}><h2>{dateLabel(night.date)} · S{night.season}</h2>
            <strong>{receipt?"Finalized":stateLabels[night.state]}</strong></div>
          {receipt ? <>
            <h2 role="status">Results recorded</h2>
            <p>{receipt.players} players · {receipt.games} games · {receipt.scores} scores</p>
            <button className={s.primary} onClick={()=>run(()=>open(night.id))}>{opening?"Opening…":"View completed night"}</button>
          </> : night.state==="finalized" ? <CompletedNight night={night as RecapNight}/> :
          night.state==="cancelled" ? <p>Night cancelled.</p> :
          night.state === "in_progress" ?
            <ActiveNight key={editor} onSubmitted={result=>{
              setReceipt(result);
              root.current?.closest("dialog")?.scrollTo(0,0);
            }} night={night} admin={options.admin} run={run} onCancel={()=>home(true)}/> :
            <NightSetup key={editor} {...{night,options,run,open}} onCancel={()=>home(true)} onPlayers={players=>setLanding(current=>current && {...current,options:{...current.options,players}})} />}
        </> : creating ? <NewNight {...{run,open}}/> : <>
          <button className={s.primary} onClick={()=>setCreating(true)}>Start a new bowling night</button>
          <h2>Resume a night</h2>
          {!nights.length && <p>No unfinished nights.</p>}
          {nights.map(n=><button className={s.night} key={n.id} onClick={()=>run(()=>open(n.id))}>
            <span>{dateLabel(n.date)}<small>Season {n.season}</small></span>
            <strong>{opening===n.id?"Opening…":stateLabels[n.state]+" ›"}</strong>
          </button>)}
          {!!options.completed?.length && <details open>
            <summary>Completed nights</summary>
            {options.completed.map(n=><button className={s.night} key={n.id} onClick={()=>run(()=>open(n.id))}>
              <span>{dateLabel(n.date)}<small>Season {n.season}</small></span>
              <strong>{opening===n.id?"Opening…":"Box score ›"}</strong>
            </button>)}
          </details>}
        </>}
      </fieldset>}
  </div>;
}

function confirmLeave(root: HTMLElement | null) {
  return !root?.querySelector("[data-unsaved]") || confirm("Leave without saving changes?");
}

function NewNight({run,open}:{run:Run;open:(id:string)=>Promise<void>}) {
  const [id] = useState(requestId);
  const [today] = useState(()=>new Intl.DateTimeFormat("sv-SE",{ timeZone:"America/New_York" }).format(new Date()));
  return <form onSubmit={e=>{
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    run(async()=>{
      await api("nights/"+id,"PUT",{date:data.get("date")});
      await open(id);
    });
  }}>
    <h2>New bowling night</h2>
    <label>Club date<input name="date" type="date" required defaultValue={today}/></label>
    <button className={s.primary}>Create night</button>
  </form>;
}
