"use client";

import { useState } from "react";
import type { Board } from "@/lib/leaderboard";
import type { Comparison } from "@/lib/comparison";
import { Season, useView } from "./HistoryTabs";
import { PlayerPicker, usePlayers, type Bowler } from "./PlayerPicker";
import styles from "./Compare.module.css";

type Row = Comparison["rows"][number];
const metrics: [Exclude<keyof Row, "id" | "sample">, string][] = [
  ["games", "Games played"], ["nights", "Nights attended"], ["average", "Average"],
  ["high", "Highest game"], ["median", "Median"], ["deviation", "Score Variation ↓"],
  ["percent150", "150+ rate"], ["games200", "200+ games"], ["recent", "Last 10 avg"],
];
const format = (n: number | null, digits = 2, suffix = "") =>
  n === null ? "—" : n.toFixed(digits) + suffix;

export default function Compare({ boards, active }: { boards: Board[]; active: boolean }) {
  const [season, setSeason] = useState("");
  const picker = usePlayers(boards[0]);
  const { players } = picker;

  return (
    <div className={styles.compare}>
      <PlayerPicker {...picker}>
        <Season seasons={boards.flatMap(b => b.season === null ? [] : [b.season])}
          value={season} change={setSeason} />
      </PlayerPicker>
      {players.length < 2 ? (
        <div className={styles.prompt}>
          <h2>{players.length ? "Choose another bowler" : "Who’s bowling?"}</h2>
          <p>Select two players for a head-to-head breakdown or add more to compare their stats.</p>
        </div>
      ) : active && <Results players={players} season={season} />}
    </div>
  );
}

function Results({ players, season }: { players: Bowler[]; season: string }) {
  const query = new URLSearchParams({ view: "compare", season });
  players.forEach(p => query.append("player", p.id));
  const { data, status } = useView<Comparison>(query.toString());
  if (status || !data) return status;
  const { rows, leaders, matchup } = data;
  return (
    <>
      {matchup && <Matchup match={matchup} players={players} />}
      {rows.every(r => !r.games) ? (
        <p role="status" className={styles.prompt}>
          No games in this season for the selected players.
        </p>
      ) : <>
        <h2>Average score</h2>
        <div className={styles.chart}>
          {players.map((p, i) => (
            <div key={p.id}>
              <span>{p.name}</span>
              <div className={styles.track}>
                <div style={{ width: `${(rows[i].average ?? 0) / 3}%`, background: p.color }} />
              </div>
              <strong>{format(rows[i].average)}</strong>
            </div>
          ))}
          <div aria-hidden><small>0</small><small>150</small><small>300</small></div>
        </div>
        <h2>Player stats</h2>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="Player comparison">
          <table>
            <thead><tr><th scope="col">Stat</th>{players.map(p =>
              <th scope="col" style={{ color: p.color }} key={p.id}>{p.name}</th>)}</tr></thead>
            <tbody>
              {metrics.map(([key, label]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  {rows.map(row => {
                    const leader = leaders.some(l => l.metric === key && l.ids.includes(row.id));
                    const value = row[key];
                    return (
                      <td key={row.id} className={leader ? styles.leader : undefined}>
                        {leader && <span className="sr-only">Leader: </span>}
                        {key === "percent150" ? format(value, 1, "%") :
                          ["average", "recent", "deviation"].includes(key) ? format(value) : value ?? "—"}
                        {key === "recent" && row.sample > 0 && <small>n = {row.sample}</small>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </>
  );
}

function Matchup({ match, players }: { match: NonNullable<Comparison["matchup"]>; players: Bowler[] }) {
  const { sides, ties, count, last, streak } = match;
  return (
    <section className={styles.match}>
      <h2>Head to head</h2>
      <div className={styles.lineup}>
        {players.map((p, i) => (
          <div key={p.id} style={{ color: p.color }}>
            <strong>{p.name}</strong>
            <b>{count ? sides[i].wins : "—"}</b>
            <span>Wins</span>
          </div>
        ))}
        <div><strong>VS</strong><b>{count ? ties : "—"}</b><span>Ties</span></div>
      </div>
      {count ? <>
        <div className={styles.distribution} aria-hidden>
          <div style={{ flex: sides[0].wins, background: players[0].color }} />
          <div style={{ flex: ties, background: "#98a7bc" }} />
          <div style={{ flex: sides[1].wins, background: players[1].color }} />
        </div>
        <p>{count} comparable {count === 1 ? "game" : "games"}</p>
        <div className={styles.duel}>
          {(["winPercent", "average", "margin"] as const).map((key, i) => (
            <div key={key}>
              <span>{["Win rate", "Average", "Biggest win"][i]}</span>
              {sides.map(side => <strong key={side.id}>
                {key === "margin" ? (side.margin ? "+" + side.margin : "—") :
                  key === "winPercent" ? format(side.winPercent, 1, "%") : format(side.average)}
              </strong>)}
            </div>
          ))}
        </div>
        <strong>{last ? `${players.find(p => p.id === last)?.name} · ${streak} straight ${streak === 1 ? "win" : "wins"}` : "No active win streak"}</strong>
      </> : <strong>No comparable games</strong>}
    </section>
  );
}
