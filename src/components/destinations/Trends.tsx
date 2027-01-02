"use client";

import { useState } from "react";
import type { Board } from "@/lib/leaderboard";
import type { TrendData, TrendKind } from "@/lib/trends";
import { Season, useView } from "./HistoryTabs";
import { PlayerPicker, usePlayers, type Bowler } from "./PlayerPicker";
import TrendChart from "./TrendChart";
import base from "./Scoreboard.module.css";
import styles from "./Trends.module.css";

type Chart = Extract<TrendKind, "seasons" | "nights">;
const charts: Record<Chart, string> = {
  seasons: "Season Averages",
  nights: "Bowling Night Averages",
};

export default function Trends({ boards, active }: { boards: Board[]; active: boolean }) {
  const picker = usePlayers(boards[0]);
  const [kind, setKind] = useState<Chart>("seasons");
  const seasons = boards.flatMap(b => b.season === null ? [] : [b.season]);
  const [season, setSeason] = useState(String(seasons.at(-1) ?? ""));
  const query = new URLSearchParams({ view: "trends", chart: kind });
  if (kind !== "seasons" && season) query.set("season", season);
  picker.selected.forEach(id => query.append("player", id));

  return (
    <div className={styles.trends}>
      <PlayerPicker {...picker}>
        <select aria-label="Chart type" value={kind} onChange={e => setKind(e.target.value as Chart)}>
          {Object.entries(charts).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
        </select>
      </PlayerPicker>
      {kind !== "seasons" && (
        <div className={styles.filters}>
          <Season seasons={seasons} value={season} change={setSeason} />
        </div>
      )}
      {!picker.players.length ? (
        <p className={base.notice}>Add a player to see their progress.</p>
      ) : active && (
        <Results key={query.toString()} query={query.toString()} kind={kind}
          players={picker.players} />
      )}
    </div>
  );
}

function Results({ query, kind, players }: {
  query: string; kind: Chart; players: Bowler[];
}) {
  const { data, status } = useView<TrendData>(query);
  if (!data || status) return status;
  const missing = players.filter((_, i) => !data.series[i].points.length);
  return (
    <>
      {missing.length > 0 && (
        <p role="status" className={styles.missing}>
          {missing.map(p => p.name).join(", ")} · No scores in this period
        </p>
      )}
      {missing.length < players.length && (
        <TrendChart data={data} players={players} kind={kind} title={charts[kind]} />
      )}
    </>
  );
}
