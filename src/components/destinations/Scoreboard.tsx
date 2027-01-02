"use client";

import { useEffect, useState } from "react";
import { average, rankPlayers, type Board, type Metric } from "@/lib/leaderboard";
import Trends from "./Trends";
import Compare from "./Compare";
import { GameHistory } from "./HistoryTabs";
import styles from "./Scoreboard.module.css";

const tabs = ["Leaderboard", "Game History", "Compare", "Trends"];
const metrics = {
  average: "Average score",
  high: "Highest score",
  games: "Games played",
  pins: "Total pins",
};
const decimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function Scoreboard() {
  const [active, setActive] = useState(0);
  const [boards, setBoards] = useState<Board[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/scoreboard", { signal: controller.signal })
      .then(response => response.ok ? response.json() : [])
      .then(data => setBoards(data))
      .catch(() => {
        if (!controller.signal.aborted) setBoards([]);
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <div role="tablist" aria-label="Scoreboard views" className={styles.tabs}>
        {tabs.map((tab, index) => (
          <button
            key={tab}
            role="tab"
            id={`board-tab-${index}`}
            aria-controls={`board-panel-${index}`}
            aria-selected={index === active}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={event => {
              const next = new Map([
                ["ArrowRight", (index + 1) % tabs.length],
                ["ArrowLeft", (index + tabs.length - 1) % tabs.length],
                ["Home", 0], ["End", tabs.length - 1],
              ]).get(event.key);
              if (next === undefined) return;
              event.preventDefault();
              setActive(next);
              document.getElementById(`board-tab-${next}`)?.focus();
            }}
          >
            {tab}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <section
          key={tab}
          className={styles.panel}
          role="tabpanel"
          id={`board-panel-${index}`}
          aria-labelledby={`board-tab-${index}`}
          hidden={active !== index}
        >
          {index === 1 ? (
            active === index && <GameHistory />
          ) : boards === null ? (
            <p role="status" className={styles.notice}>Loading standings…</p>
          ) : !boards[0]?.club.games ? (
            <p role="status" className={styles.notice}>Bowling history is unavailable. Check back later.</p>
          ) : index === 3 ? (
            <Trends boards={boards} active={active === index} />
          ) : index === 2 ? (
            <Compare boards={boards} active={active === index} />
          ) : (
            <Leaderboard boards={boards} />
          )}
        </section>
      ))}
    </>
  );
}

function Leaderboard({ boards }: { boards: Board[] }) {
  const [scope, setScope] = useState(0);
  const [minimum, setMinimum] = useState(0);
  const [metric, setMetric] = useState<Metric>("average");
  const board = boards[scope];
  const { club } = board;
  const rows = rankPlayers(board, metric, minimum);
  const columns: [Metric, string][] = [["average", "Avg"], ["high", "High"], ["games", "Games"]];
  if (metric === "pins") columns.push(["pins", "Pins"]);

  return (
    <>
      <div className={styles.scope}>
        <h2>Club totals</h2>
        <select aria-label="Season" value={scope} onChange={e => setScope(Number(e.target.value))}>
          {boards.map(({ season }, index) => (
            <option key={index} value={index}>{season ? `Season ${season}` : "All seasons"}</option>
          ))}
        </select>
      </div>
      <dl className={styles.summary}>
        <div><dt>Games</dt><dd>{club.games}</dd></div>
        <div><dt>Nights</dt><dd>{board.nights}</dd></div>
        <div><dt>Club avg</dt><dd>{decimal.format(average(club))}</dd></div>
        <div><dt>High</dt><dd>{club.high}</dd></div>
      </dl>
      <div className={styles.filters}>
        <label>Rank by
          <select value={metric} onChange={e => setMetric(e.target.value as Metric)}>
            {Object.entries(metrics).map(([value, name]) => (
              <option key={value} value={value}>{name}</option>
            ))}
          </select>
        </label>
        <label>Minimum games
          <select value={minimum} onChange={e => setMinimum(Number(e.target.value))}>
            {[0, 10, 25, 50].map(n => (
              <option key={n} value={n}>{n || "No minimum"}</option>
            ))}
          </select>
        </label>
      </div>
      <p className={styles.note} role="status">
        {rows.length} of {board.players.length} players · Minimum applies to rankings only
      </p>
      {rows.length === 0 ? (
        <p className={styles.notice}>No players qualify. Lower the minimum or choose another season.</p>
      ) : (
        <table className={styles.table} aria-label="Player rankings">
          <thead>
            <tr>
              <th scope="col" aria-label="Rank">#</th>
              <th scope="col">Player</th>
              {columns.map(([key, label]) => (
                <th key={key} scope="col" aria-label={metrics[key]}
                  aria-sort={key === metric ? "descending" : undefined}>
                  {label}{key === metric && "↓"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <td>{row.rank}</td>
                <th scope="row">{row.displayName}</th>
                {columns.map(([key]) => (
                  <td key={key} className={key === metric ? styles.sorted : undefined}>
                    {key === "average" ? decimal.format(average(row)) : row[key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
