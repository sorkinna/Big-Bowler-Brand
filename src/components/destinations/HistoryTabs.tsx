"use client";

import { useEffect, useState } from "react";
import type { NightPage } from "@/lib/history-views";
import base from "./Scoreboard.module.css";
import styles from "./HistoryTabs.module.css";

const decimal = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const average = (value: number | null) => value === null ? "—" : decimal.format(value);

export function useView<T>(query: string) {
  const [result, setResult] = useState<{ query: string; data?: T; failed?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const url = "/api/scoreboard?" + query;
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(data => {
        if (!controller.signal.aborted) setResult({ query: url, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ query: url, failed: true });
      });
    return () => controller.abort();
  }, [url, attempt]);

  const status = result?.query !== url ? (
    <p role="status" className={base.notice}>Loading scores…</p>
  ) : result.failed ? (
    <div role="alert" className={base.notice}>
      Could not load scores. <button className={base.action} onClick={() => {
        setResult(undefined);
        setAttempt(n => n + 1);
      }}>Try again</button>
    </div>
  ) : null;
  return { data: result?.data, status };
}

export function Season({ seasons, value, change }: {
  seasons: number[]; value: string; change: (value: string) => void;
}) {
  return (
    <label>Season
      <select value={value} onChange={e => change(e.target.value)}>
        <option value="">All seasons</option>
        {seasons.map(s => <option value={s} key={s}>Season {s}</option>)}
      </select>
    </label>
  );
}

export function GameHistory() {
  const [season, setSeason] = useState("");
  const [session, setSession] = useState("");
  const query = new URLSearchParams({ view: "nights", season, session });
  const { data, status } = useView<NightPage>(query.toString());
  if (!data) return status;
  const { sessions, rows, columns, summary } = data;
  const index = sessions.findIndex(s => s.id === data.session?.id);

  return (
    <div className={styles.view}>
      <div className={`${styles.controls} ${styles.nightControls}`}>
        <Season seasons={data.seasons} value={season} change={value => {
          setSeason(value);
          setSession("");
        }} />
        <label>Bowling night
          <select value={session || data.session?.id || ""} onChange={e => setSession(e.target.value)}>
            {sessions.map(s => <option key={s.id} value={s.id}>{s.date}</option>)}
          </select>
        </label>
      </div>
      {status ?? (!data.session ? <p role="status" className={base.notice}>No nights available.</p> : <>
        <div className={styles.navigation}>
          <button className={base.action} disabled={index >= sessions.length - 1} onClick={() => setSession(sessions[index + 1].id)}>← Previous</button>
          <span role="status">Season {data.session.season} · {data.session.date}</span>
          <button className={base.action} disabled={index <= 0} onClick={() => setSession(sessions[index - 1].id)}>Next →</button>
        </div>
        <dl className={`${base.summary} ${styles.stats}`}>
          <div><dt>Bowlers</dt><dd>{rows.length}</dd></div>
          <div><dt>Games</dt><dd>{summary.games}</dd></div>
          <div><dt>Average</dt><dd>{average(summary.average)}</dd></div>
        </dl>
        {rows.length === 0 ? <p className={base.notice}>No scores recorded.</p> : <>
          <div className={styles.highlights}>
            <p>High game <strong>{summary.high}</strong> · {data.highPlayers.join(", ")}</p>
            <p>High average <strong>{average(data.best)}</strong> · {data.bestPlayers.join(", ")}</p>
          </div>
          {columns.length > 2 && <p className={styles.hint}>Scroll across for totals and averages →</p>}
          <div className={styles.scroll} role="region" aria-label="Bowling night scores" tabIndex={0}>
            <table className={styles.night}>
              <thead><tr>
                <th scope="col">Player</th>
                {columns.map(n => <th scope="col" key={n ?? "unknown"}>{n === null ? "Unknown" : "Game " + n}</th>)}
                <th scope="col">Total</th><th scope="col">Avg</th>
              </tr></thead>
              <tbody>{rows.map(row => (
                <tr key={row.id}>
                  <th scope="row">{row.displayName}</th>
                  {row.cells.map((scores, i) => (
                    <td key={i}>{scores.length ? scores.map((score, j) => (
                      <span className={score === summary.high ? styles.gold : undefined} key={j}>{score}</span>
                    )) : "—"}</td>
                  ))}
                  <td>{row.total}</td>
                  <td className={row.average === data.best ? styles.gold : undefined}>{average(row.average)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className={base.note}>Only recorded scores count toward averages. {columns.includes(null) && "Unknown means no game number was recorded."}</p>
        </>}
      </>)}
    </div>
  );
}
