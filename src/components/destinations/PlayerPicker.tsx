import { useState, type ReactNode } from "react";
import type { Board } from "@/lib/leaderboard";
import base from "./Scoreboard.module.css";
import styles from "./Compare.module.css";

export type Bowler = { id: string; name: string; color: string };

export function usePlayers(board: Board) {
  const [selected, setSelected] = useState<string[]>([]);
  const roster = [...board.players].sort((a,b) => a.displayName.localeCompare(b.displayName))
    .map(({ id, displayName }, index) => ({
      id, name: displayName, color: `hsl(${(index * 137 + 39) % 360} 75% 73%)`,
    }));
  const players = selected.map(id => roster.find(p => p.id === id)!);

  return { players, roster, selected, setSelected };
}

type PickerProps = ReturnType<typeof usePlayers> & { children: ReactNode };

export function PlayerPicker({ players, roster, selected, setSelected, children }: PickerProps) {
  return (
    <>
      <div className={styles.controls}>
        <select aria-label="Add player" value="" disabled={players.length === roster.length}
          onChange={e => setSelected([...selected, e.target.value])}>
          <option value="" disabled>+ Add player</option>
          {roster.filter(p => !selected.includes(p.id)).map(p =>
            <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {children}
      </div>
      {players.length > 0 && (
        <div className={styles.chips}>
          {players.map(p => (
            <button className={styles.chip} key={p.id} style={{ color: p.color }} aria-label={`Remove ${p.name}`}
              onClick={() => setSelected(selected.filter(id => id !== p.id))}>
              {p.name} <span aria-hidden>×</span>
            </button>
          ))}
          <button className={base.action} onClick={() => setSelected([])}>Clear all</button>
        </div>
      )}
    </>
  );
}
