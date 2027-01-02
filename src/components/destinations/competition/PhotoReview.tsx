import { useRef, useState } from "react";
import Image from "next/image";
import type { NightSnapshot } from "@/lib/competition.server";
import type { Cells } from "@/lib/score-review";
import { imageLimit, readPhotos, selectionLimit, type CompletedBatch } from "@/lib/photo-batches";
import { canRemember, keyFor, groupObservations, matchGroup, reconcileGroups, suggest, type Mapping, type PhotoSource, type Scan } from "@/lib/photo-scores";
import { api, RequestError } from "./client";
import s from "./Competition.module.css";
import r from "./Review.module.css";

async function prepare(file:File) {
  if(file.size>20000000 || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type))
    throw Error("Choose a supported photo under 20 MB.");
  const bitmap=await createImageBitmap(file,{imageOrientation:"from-image"});
  try {
    const canvas=document.createElement("canvas");
    // Keep the original detail where possible. Reduce JPEG quality before
    // resampling, always drawing from the oriented original.
    for(const edge of [2304,2048,1792,1536,1280]){
      const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.round(bitmap.width*scale);
      canvas.height=Math.round(bitmap.height*scale);
      if(Math.min(canvas.width,canvas.height)<120) throw Error("Choose a larger photo.");
      canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const quality of [0.91,0.85,0.78]){
        const url=canvas.toDataURL("image/jpeg",quality);
        if(url.startsWith("data:image/jpeg;base64,") && url.length<=imageLimit) return url;
      }
    }
    throw Error("Could not resize this photo. Try a closer shot.");
  } finally {bitmap.close();}
}

type Props = { night:NightSnapshot; original:Cells[]; prior?:PhotoSource[]; back:()=>void; apply:(games:Cells[],sources:PhotoSource[])=>void };

export default function PhotoReview({night,original,prior,back,apply}:Props){
  const [zoom,setZoom]=useState<number>();
  const batches=useRef<CompletedBatch[]>([]);
  const camera=useRef<HTMLInputElement>(null);
  const album=useRef<HTMLInputElement>(null);
  const [photos,setPhotos]=useState<string[]>([]);
  const [scan,setScan]=useState<Scan>();
  const [maps,setMaps]=useState<Mapping[]>([]);
  const [choices,setChoices]=useState<Record<string,string>>({});
  const [partial,setPartial]=useState(false);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [remember,setRemember]=useState<Record<string,string>>({});
  const [editing,setEditing]=useState<number[]>([]);
  const roster=night.participants;
  const path="nights/"+night.id;
  const groups=groupObservations(scan?.monitors??[]);
  const result=scan && reconcileGroups(groups,maps,roster,original);
  const ready=result && !result.issues.length && result.games.length>0 &&
    result.conflicts.every(c=>choices[c.game+":"+c.id]);
  async function perform(label:string,fn:()=>Promise<void>){
    setBusy(label);setError("");
    try {await fn();}
    catch(e){setPartial(batches.current.length>0);setError(e instanceof RequestError?e.message:e instanceof Error && label==="Preparing…" && e.name==="Error"?
      e.message:"Could not process photos. Try a smaller JPEG or enter manually.");}
    finally{setBusy("");}
  }
  function add(input:HTMLInputElement){
    const files=Array.from(input.files??[]);
    input.value="";
    if(!files.length)return;
    void perform("Preparing…",async()=>{
      if(files.length+photos.length>selectionLimit) throw Error("Choose up to eight photos at a time.");
      const next=[...photos];
      for(const [i,file] of files.entries()){
        setBusy("Preparing photo "+(i+1)+" of "+files.length+"…");
        const url=await prepare(file);
        if(next.includes(url)) throw Error("Duplicate photo. Select different images.");
        next.push(url);
      }
      setPhotos(next);
    });
  }
  function extract(){
    void perform("Reading scoreboards…",async()=>{
      const data=await readPhotos(photos,batches.current,
        images=>api<Scan>(path+"/photos","POST",{images}),
        (done,total)=>setBusy(total===1?"Reading scoreboards…":"Reading photo "+(done+1)+" of "+total+"…"));
      const lanes=groupObservations(data.monitors);
      const matches=lanes.map(m=>matchGroup(m,roster,data.aliases,prior));
      const review=reconcileGroups(lanes,matches,roster,original);
      if(process.env.NODE_ENV==="development")
        console.debug("Scoreboard scan",data.usage,review.checks.map(c=>c.status));
      if(!review.issues.length && !review.conflicts.length) {
        apply(review.games,review.sources);
        return;
      }
      setEditing([]);
      setRemember({});
      setMaps(matches);
      setScan(data);
      setZoom(undefined);
      setChoices({});
    });
  }
  function update(i:number,patch:Partial<Mapping>){
    if(patch.ids) {
      const next={...remember};
      patch.ids.forEach((id,j)=>{if(id!==maps[i].ids[j]) delete next[i+":"+j];});
      setRemember(next);
    }
    setMaps(maps.map((m,j)=>i===j?{...m,...patch}:m));
    setChoices({});
  }
  function useScores(){
    if(!ready)return;
    const merged=result.games.map(game=>({...game}));
    for(const c of result.conflicts){
      const v=choices[c.game+":"+c.id];
      merged[c.game-1][c.id]=v==="absent"?null:v==="blank"?"":v;
    }
    if(!scan)return;
    const requests=new Map<string,string>();
    for(const [row,player] of Object.entries(remember)){
      const [i,j]=row.split(":").map(Number);
      const name=groups[i].players[j].name;
      if(maps[i].ids[j]!==player || !canRemember(name,player,roster,scan.aliases))continue;
      const label=keyFor(name);
      if(requests.has(label)&&requests.get(label)!==player){
        setError("Choose one player to remember for "+name+".");return;
      }
      requests.set(label,player);
    }
    if(requests.size && !confirm("Remember these aliases for future nights?\n"+[...requests].map(([label,id])=>
      label+" → "+roster.find(p=>p.playerId===id)?.displayName).join("\n"))) return;
    void perform("Confirming players…",async()=>{
      for(const [label,player] of requests){
        await api(path+"/alias","POST",{label,player});
        setScan(prev=>prev && {...prev,aliases:{...prev.aliases,[label]:player}});
      }
      apply(merged,result.sources);
    });
  }
  return <fieldset className={r.photos} disabled={!!busy} data-unsaved={!!photos.length||undefined} data-pending={!!busy||undefined}>
    <button className={s.back} onClick={()=>{
      if(!photos.length || confirm("Discard these photos and return to manual review?")) back();
    }}>← Manual review</button>
    <h2>{!scan?"Scoreboard photos":result?.issues.length?"Confirm matches":"Check scores"}</h2>
    {!scan && <>
      <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e=>add(e.target)}/>
      <input hidden ref={album} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple onChange={e=>add(e.target)}/>
      <div className={s.row}>
        <button onClick={()=>camera.current?.click()}>Take photo</button>
        <button onClick={()=>album.current?.click()}>Choose photos</button>
      </div>
      <small>Up to eight photos. Extract sends images and roster names to OpenAI.</small>
    </>}
    {!scan && <div className={r.previews}>
      {photos.map((url,i)=><div key={i} style={{gridColumn:zoom===i?"1/-1":undefined}}>
        <button aria-label={"Zoom preview "+(i+1)} onClick={()=>setZoom(zoom===i?undefined:i)}>
          <Image unoptimized width={320} height={200} src={url} alt={"Scoreboard "+(i+1)}/>
        </button>
        <button onClick={()=>{batches.current=batches.current.filter(b=>!b.photos.includes(url));setPhotos(photos.filter(p=>p!==url));setError("");}}>Remove {i+1}</button>
      </div>)}
    </div>}
    {!scan && <button className={s.primary} disabled={!photos.length} onClick={extract}>{busy || (error?"Retry extraction":"Extract scores")}</button>}
    {scan && result && <>
      {groups.map((m,i)=>{
        const map=maps[i];
        const initial=matchGroup(m,roster,scan.aliases,prior);
        const ambiguous=initial.numbers.includes(0)||new Set(initial.numbers).size!==initial.numbers.length;
        const uncertainLane=!initial.lane;
        const showAll=editing.includes(i);
        const resolved=map.ids.flatMap((id,j)=>{
          const player=roster.find(x=>x.playerId===id);
          return player && initial.ids[j]===id && !showAll ? [player.displayName] : [];
        });
        return <section key={i}>
          {(uncertainLane || showAll) && <label>Alley {m.lane??"?"} · BBB lane
            <select value={map.lane} onChange={e=>{
              const lane=+e.target.value;
              setEditing([...editing,i]);
              update(i,{lane,ids:map.ids.map(id=>roster.some(x=>x.playerId===id&&x.lane===lane)?id:"")});
            }}>
              <option value={0}>Select lane</option><option value={1}>Lane 1</option><option value={2}>Lane 2</option>
            </select>
          </label>}
          {!!map.lane && <>
            {resolved.length ? <div className={s.line}>
              <small>Lane {map.lane} · {resolved.join(", ")}</small>
              <button onClick={()=>setEditing([...editing,i])}>Edit</button>
            </div> : <h3>Lane {map.lane}</h3>}
            {m.players.map((p,j)=>{
              const id=map.ids[j], row=i+":"+j;
              if(id && initial.ids[j]===id && !showAll)return null;
              const candidates=roster.filter(x=>x.lane===map.lane);
              const hints=suggest(p.name,candidates);
              return <div key={j}>
                <label>{p.name||"Unknown player "+(j+1)}
                  <select value={id} onChange={e=>update(i,{ids:map.ids.map((x,k)=>k===j?e.target.value:x)})}>
                    <option value="">Match player</option>
                    {candidates.map(x=><option key={x.playerId} value={x.playerId} disabled={id!==x.playerId&&map.ids.includes(x.playerId)}>
                      {x.displayName}{!id&&hints.includes(x)?" · suggested":""}
                    </option>)}
                    <option value="-">Ignore row</option>
                  </select>
                </label>
                {canRemember(p.name,id,roster,scan.aliases) &&
                  <label className={r.remember}>
                    <input type="checkbox" checked={remember[row]===id}
                      onChange={e=>setRemember({...remember,[row]:e.target.checked?id:""})}/>
                    Remember alias
                  </label>}
              </div>;
            })}
          </>}
          {ambiguous && map.numbers.map((n,j)=>
            (!initial.numbers[j]||initial.numbers.indexOf(initial.numbers[j])!==initial.numbers.lastIndexOf(initial.numbers[j])) &&
            <label key={j}>Column {j+1} · Game number
              <input inputMode="numeric" value={n||""} onChange={e=>update(i,{numbers:map.numbers.map((v,k)=>k===j?Number(e.target.value.replace(/\D/g,"").slice(0,5)):v)})}/>
            </label>)}
        </section>;
      })}
      {result.issues.filter(issue=>!issue.includes("Resolve each")&&!issue.includes("Choose a BBB")).map(issue=><p role="alert" key={issue}>{issue}</p>)}
      {result.conflicts.map(c=>{
        const key=c.game+":"+c.id, old=original[c.game-1]?.[c.id];
        return <label key={key}>Game {c.game} · {roster.find(p=>p.playerId===c.id)?.displayName} · Conflict
          <select value={choices[key]??""} onChange={e=>setChoices({...choices,[key]:e.target.value})}>
            <option value="">Choose score</option>
            {c.options.map(v=><option key={v} value={v}>{v==="absent"?"Did not bowl":v}{v===old || v==="absent"?" · current":" · photo"}</option>)}
            {!old&&<option value="blank">Enter manually</option>}
          </select>
        </label>;
      })}
      <button className={s.primary} disabled={!ready} onClick={useScores}>Review scores</button>
      <button className={r.manual} onClick={()=>setScan(undefined)}>Change photos</button>
    </>}
    {busy && scan && <p role="status">{busy}</p>}
    {error&&<p role="alert">{error}
      {!scan && partial && " Completed photos kept for retry."}
    </p>}
  </fieldset>;
}
