import { useState } from "react";
import { Camera, Pencil } from "lucide-react";
import type { NightSnapshot } from "@/lib/competition.server";
import type { Receipt, SavedResults } from "@/lib/score-review";
import { api, type Run } from "./client";
import ScoreReview from "./ScoreReview";
import s from "./Competition.module.css";
import r from "./Review.module.css";

type Props = { night: NightSnapshot; admin: boolean; run: Run; onCancel: () => void; onSubmitted:(receipt:Receipt)=>void };

export default function ActiveNight({ night, admin, run, onCancel, onSubmitted }: Props) {
  const [editing, setEditing] = useState<"manual"|"photos">();
  const [saved, setSaved] = useState<SavedResults>({ games: night.games, revision: night.revision });
  const { bestN, handicap } = night.settings;
  const lanes = [1, 2].map(lane => night.participants.filter(p => p.lane === lane));
  const rows = Math.max(...lanes.map(lane => lane.length)) + (handicap ? 2 : 1);

  if (editing) return <ScoreReview startPhotos={editing==="photos"} night={night} saved={saved} onSaved={setSaved} onSubmitted={onSubmitted}
    onClose={() => setEditing(undefined)} run={run} />;

  return <>
    <p>{bestN ? `Best ${bestN} per lane` : "All scores count"} · Teams locked</p>
    <div className={s.lanes}>
      {lanes.map((players, i) => (
        <section key={i} style={{ gridRow: `span ${rows}` }}>
          <h3>Lane {i+1}</h3>
          {players.map(p => <div key={p.playerId} className={s.player}>{p.displayName}</div>)}
          {handicap && <div className={s.handicap} style={{gridRow:-2}}>
            Handicap {handicap[i] ? <strong>+{handicap[i]}</strong> : "—"}
          </div>}
        </section>
      ))}
    </div>
    <h2>Night results</h2>
    {saved.games.length > 0 && <p>{saved.games.length} {saved.games.length === 1 ? "game" : "games"} saved · Open for corrections</p>}
    <button className={s.primary} onClick={()=>setEditing("photos")}>
      <Camera size={18} aria-hidden/> Upload Scoreboard Photos
    </button>
    <button className={r.manual} onClick={() => setEditing("manual")}>
      <Pencil size={16} aria-hidden/> Enter Scores Manually
    </button>
    {admin && <button className={s.danger} onClick={() => {
      if (!confirm("Cancel this night? This cannot be undone.")) return;
      run(async () => {
        await api("nights/"+night.id+"/cancel","POST",{expected:saved.revision});
        onCancel();
      });
    }}>Cancel night</button>}
  </>;
}
