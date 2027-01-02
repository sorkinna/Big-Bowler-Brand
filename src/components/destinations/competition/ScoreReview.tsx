import PhotoReview from "./PhotoReview";
import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { photoChecks } from "@/lib/photo-scores";
import { standings, type Teams } from "@/lib/competition";
import type { NightSnapshot } from "@/lib/competition.server";
import {
  mergePhotos, reviewMatrix, initialReview, matchesSaved, MAX_GAMES, parseScore, type Receipt,
  replacementIntent, type Removal, type ReviewDraft, type SavedResults,
} from "@/lib/score-review";
import { api, RequestError, type Run } from "./client";
import s from "./Competition.module.css";
import r from "./Review.module.css";

type Props = {
  night: NightSnapshot;
  saved: SavedResults;
  onSaved: (state: SavedResults) => void;
  onSubmitted: (receipt: Receipt) => void;
  onClose: () => void;
  run: Run;
  startPhotos?: boolean;
  initial?: ReviewDraft;
};

const outcome = (winner: number | null) => winner ? `Lane ${winner} wins` : "Tie";

export default function ScoreReview({ night, saved, onSaved, onSubmitted, onClose, run, initial, startPhotos }: Props) {
  const [stacked,setStacked]=useState(false);
  const [photos,setPhotos]=useState(startPhotos);
  const [pristine,setPristine]=useState(!saved.games.length && !initial);
  const [draft, setDraft] = useState(() => initial ?? initialReview(saved));
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [removal,setRemoval] = useState<Removal>();
  const [failed, setFailed] = useState(false);
  const tabs = useRef<HTMLDivElement>(null);
  const { games } = draft;
  const { handicap, bestN } = night.settings;
  const { participants } = night;
  const roster = participants.map(p => p.playerId);
  const teams: Teams = [[], []];
  for (const p of participants) if (p.lane) teams[p.lane-1].push(p.playerId);
  const rules = { bestN: bestN ?? undefined, handicap: handicap ?? undefined };
  const matrix = reviewMatrix(draft,roster);
  const {findings}=photoChecks(draft.sources??[],participants,games);
  const complete = !draft.unresolved.length && matrix.every(g => g !== null);
  const summary = complete ? standings(teams, matrix, rules) : null;
  const wins = (lane: number | null) => summary?.results.filter(g => g.contested && g.winner === lane).length;
  const confirmed = matrix.map((scores,i) => matchesSaved(scores,saved.games[i]));
  const intent = replacementIntent(saved,games.length,removal);
  const dirty = games.length < saved.games.length || games.some((cells,i) => !confirmed[i] && (saved.games[i] || Object.values(cells).some(v=>v!=="")));
  const scoreCount = games.reduce((count,g)=>count+roster.filter(id=>parseScore(g[id])!=null).length,0);
  const path = "nights/" + night.id;
  const rows = Math.max(teams[0].length,teams[1].length) + (handicap ? 3 : 2);

  function select(i: number) {
    setIndex(i);
    requestAnimationFrame(() => tabs.current?.children[i]?.scrollIntoView({block:"nearest",inline:"nearest"}));
  }

  function edit(next: ReviewDraft["games"]) {
    setPristine(false);
    setMessage("");
    setDraft({ ...draft, games: next });
  }

  function remove(index:number) {
    if (failed || !intent || games.length === 1) return;
    if (index < saved.games.length) {
      if (!confirm(`Remove saved Game ${index+1} from review? Later games will be renumbered. Saved results change only on submission.`)) return;
      setRemoval({revision:saved.revision,original:saved.games.length,remaining:games.length-1});
    } else if (Object.values(games[index]).some(v=>v!=="") && !confirm(`Remove Game ${index+1} and its entered scores?`)) return;
    setMessage("");
    setPristine(false);
    setDraft({...draft,games:games.filter((_,i)=>i!==index),
      sources:draft.sources?.filter(s=>!s.map.numbers.includes(index+1)).map(s=>({
        ...s,map:{...s.map,numbers:s.map.numbers.map(n=>n>index+1?n-1:n)}
      })),
    });
    select(Math.min(index, games.length-2));
  }

  function submit() {
    const warning = games.length < saved.games.length
      ? `Replace ${saved.games.length} saved games with ${games.length}? Removed scores will be lost. ` : "";
    if (!complete || !intent || !confirm(warning+"Publish "+scoreCount+" scores from "+games.length+" games and close this night? Results will be final.")) return;
    run(async () => {
      setFailed(false);
      setMessage("Submitting results · waiting for confirmation…");
      try {
        const receipt=await api<Receipt>(path+"/submit","POST",{expected:saved.revision,games:matrix,...intent});
        if(receipt?.scores!==scoreCount || receipt.games!==games.length || !receipt.players) throw Error();
        onSubmitted(receipt);
      } catch (error) {
        setFailed(true);
        const status = error instanceof RequestError ? error.status : 0;
        setMessage(status === 409 ? "Night changed or already published. Check saved scores." :
          status === 401 || status === 403 ? "Club sign-in required to submit." :
          status===400 ? "Review all scores and absences before submitting." :
          "Submission unconfirmed. Retry unchanged or check saved scores.");
      }
    });
  }

  // After a conflict, retain new local games and unopposed edits. Require a
  // decision for each game that changed both locally and on the server.
  function refresh() {
    run(async () => {
      try {
        const remote = await api<NightSnapshot>(path);
        if (remote.state !== "in_progress") {
          setMessage("This night is no longer open. Return to bowling nights.");
          return;
        }
        // Never merge renumbered games by index against a newer revision.
        if (removal || !intent) {
          if (remote.revision !== saved.revision || !intent) {
            if (!confirm("Reload saved games and discard local changes? Games may have been renumbered.")) return;
            onSaved({revision:remote.revision,games:remote.games});
            setDraft(initialReview(remote));
            setRemoval(undefined);
            setIndex(0);
          }
          setFailed(false);
          setMessage("Saved scores checked. Review before submitting.");
          return;
        }
        const merged = games.slice();
        const latest = initialReview(remote);
        for (const [i, game] of remote.games.entries()) {
          const local = matrix[i];
          if (matchesSaved(local,game)) continue;
          const changed = saved.games[i] &&
            !matchesSaved(saved.games[i].scores,game);
          const localEdit = !confirmed[i] && games[i] && Object.values(games[i]).some(v=>v!=="");
          if (localEdit && saved.games[i] && !changed) continue;
          if (localEdit && !confirm(`Game ${i+1} also changed online. Replace your entries with the saved scores? Cancel keeps your entries for review.`)) continue;
          merged[i] = latest.games[i];
        }
        onSaved({ revision:remote.revision, games:remote.games });
        setDraft({ ...draft, games:merged });
        setFailed(false);
        setMessage("Saved scores checked. Review any remaining changes.");
      } catch {
        setMessage("Could not check saved scores. Your entries are still here.");
      }
    });
  }

  if(photos) return <section data-unsaved={dirty||undefined}>
    <PhotoReview night={night} prior={draft.sources} original={pristine?[]:games} back={()=>setPhotos(false)}
      apply={(next,sources)=>{
        setDraft(mergePhotos(draft,next,sources));
        setMessage("");
        setPristine(false);
        setStacked(true);
        setPhotos(false);
        setIndex(0);
      }}/>
  </section>;

  return <section data-unsaved={dirty || undefined}>
    <button className={s.back} onClick={()=>{
      if (!dirty || confirm("Discard unsaved scores?")) onClose();
    }}>← Night overview</button>
    <button className={r.manual} disabled={failed} onClick={()=>setPhotos(true)}>Add scoreboard photos</button>
    {stacked ? <p>
      {roster.length} players · {games.length} {games.length===1?"game":"games"} · {scoreCount} scores
    </p> : <>
      <div className={r.tabs} ref={tabs} role="group" aria-label="Choose game">
        {games.map((_,i)=><button key={i} aria-pressed={i===index} onClick={()=>select(i)}>
          Game {i+1}
          {matrix[i] && <Check size={15} aria-label="Complete"/>}
        </button>)}
      </div>
      <div className={s.row}>
        <button disabled={games.length>=MAX_GAMES} onClick={()=>{edit([...games,{}]);select(games.length);}}>+ Add game</button>
        <button disabled={failed || games.length===1 || !intent} onClick={()=>remove(index)}>Remove game</button>
      </div>
    </>}

    {draft.unresolved.map((item,i)=><p key={i} role="alert">Game {item.game} · Lane {item.lane} · Check {item.name}</p>)}
    {(stacked ? games.map((_,i)=>i) : [index]).map(index=>{
      const selected = matrix[index];
      const game = summary?.results[index] ?? (selected && standings(teams,[selected],rules).results[0]);
      return <section key={index} className={stacked?r.stacked:undefined}>
        <div className={s.line}>
          <h2>Game {index+1}</h2>
          <strong>{game && !game.contested ? "Individual only" : bestN ? `Best ${game?.bestN??bestN} per lane` : "All scores"}</strong>
        </div>
        {[...findings].filter(([,gameNumber])=>gameNumber===index+1).map(([warning])=>
          <small role="alert" key={warning}>{warning}</small>)}
        <div className={s.lanes}>
          {teams.map((ids,lane) => <section key={lane} style={{gridRow:`span ${rows}`}}>
            <h3>Lane {lane+1}</h3>
            {ids.map(id=>{
              const name = participants.find(p=>p.playerId===id)!.displayName;
              const value = games[index][id] ?? "";
              const parsed = parseScore(value);
              const absent=games[index][id]===null;
              const excluded = game?.contested && !absent && !game.lanes[lane].players.includes(id);
              return <div key={id} className={r.cell} data-excluded={excluded || undefined}>
                {absent ? <>
                  <span>{name}</span>
                  <button aria-label={name+", did not bowl. Enter a score"} onClick={()=>
                    edit(games.map((g,i)=>i===index?{...g,[id]:""}:g))}>Did not bowl</button>
                </> : <>
                  <label htmlFor={"score-"+index+"-"+id}>{name}</label>
                  <input id={"score-"+index+"-"+id} type="text" inputMode="numeric" autoComplete="off" required
                    placeholder="—" aria-label={`Game ${index+1}, Lane ${lane+1}, ${name}`}
                    aria-invalid={parsed===undefined} value={value}
                    onChange={event=>edit(games.map((cells,i)=>i===index?{...cells,[id]:event.target.value}:cells))}/>
                  {parsed===null ? <>
                    {stacked && <small>Missing score</small>}
                    <button aria-label={"Mark "+name+" absent in Game "+(index+1)}
                      onClick={()=>edit(games.map((g,i)=>i===index?{...g,[id]:null}:g))}>Mark absent</button>
                  </> : parsed===undefined ? <small role="alert">Enter 0–300</small> :
                    excluded ? <small>Not counted</small> : null}
                </>}
              </div>;
            })}
            {handicap && <div className={s.handicap}>Handicap {(!game || game.contested) && handicap[lane] ? <strong>+{handicap[lane]}</strong> : "—"}</div>}
            <div className={s.total}>{game?.contested ? game.lanes[lane].adjusted : "—"}<small>Adjusted pins</small></div>
          </section>)}
        </div>
        <div className={s.line}>
          <p aria-live="polite">{game ? (game.contested ? `Game ${index+1} · ${outcome(game.winner)}` : "Uncontested · individual scores only") :
            roster.every(id=>games[index][id]===null) ? "Enter at least one score or remove this game." : "Complete this game to see the result."}</p>
          {stacked && games.length>1 && intent &&
            <button disabled={failed} aria-label={"Remove Game "+(index+1)} onClick={()=>remove(index)}>Remove</button>}
        </div>
      </section>;
    })}
    {stacked && <button disabled={games.length>=MAX_GAMES} onClick={()=>edit([...games,{}])}>+ Add game</button>}
    {summary?.contested ? <div className={r.summary}>
      <strong>Night · {outcome(summary.winner)}</strong>
      <span>Ties {wins(null)}</span>
      {[1,2].map(lane=><div key={lane}>Lane {lane}<b>{summary.totals[lane-1]} pins</b>Wins {wins(lane)}</div>)}
    </div> : <p>{matrix.filter(Boolean).length} of {games.length} games complete</p>}
    <div role={failed?"alert":"status"}>
      {message}
    </div>
    {!intent && <p role="alert">Review is missing saved games. Reload before submitting.</p>}
    {(failed || !intent) && <button className={r.manual} onClick={refresh}>Check saved scores</button>}
    <button className={s.primary} disabled={!complete || !intent} onClick={submit}>Submit Results</button>
  </section>;
}
