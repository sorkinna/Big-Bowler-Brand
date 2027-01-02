import { scoreAxis } from "./scoreAxis";
import { useEffect, useRef, useState } from "react";
import type { TrendData, TrendKind, TrendPoint } from "@/lib/trends";
import type { Bowler } from "./PlayerPicker";
import base from "./Scoreboard.module.css";
import styles from "./Trends.module.css";

const height = 268;
const left = 36;
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function detail(point: TrendPoint, kind: TrendKind) {
  if (kind === "seasons" || kind === "nights") return `${point.value.toFixed(2)} · ${point.games} ${point.games === 1 ? "game" : "games"}`;
  const game = point.gameNumber == null ? "Game —" : `G${point.gameNumber}`;
  if (point.carriedFrom) return `Entering: ${point.value} · ${fullDate.format(Date.parse(point.carriedFrom))}`;
  return `${game} · ${kind === "rolling" ? point.value.toFixed(2) : point.value}`;
}

type Props = { data: TrendData; players: Bowler[]; kind: TrendKind; title: string };

export default function TrendChart({ data: { series, axis }, players, kind, title }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(296);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);

  const { ticks: scores, y } = scoreAxis(series.flatMap(s => s.points.map(p => p.value)));
  const seasonal = kind === "seasons";
  const right = width - 16;
  const first = seasonal ? 0 : Date.parse(axis[0]);
  const span = seasonal ? 0 : Date.parse(axis[axis.length - 1]) - first;
  const positions = new Map(axis.map((key, index) => {
    const fraction = axis.length === 1 ? 0.5 : seasonal
      ? index / (axis.length - 1) : (Date.parse(key) - first) / span;
    return [key, left + fraction * (right - left)];
  }));
  const x = (key: string) => positions.get(key)!;
  const available = new Set(series.flatMap(s => s.points.map(p => p.key)));
  const keys = axis.filter(key => available.has(key));
  const [index, setIndex] = useState(keys.length - 1);
  const selected = keys[index];
  const ticks = axis.length === 1 ? 1 : Math.min(7, Math.max(2, Math.floor((right - left) / 76)));
  const labels = seasonal ? axis.map(key => ({ x: x(key), text: "S" + key })) :
    Array.from({ length: ticks }, (_, i) => {
      const t = ticks === 1 ? 0.5 : i / (ticks - 1);
      const date = first + t * span;
      return { x: left + t * (right - left), text: span < 86400000 * 180
        ? fullDate.format(date).split(",")[0] : shortDate.format(date).replace(" ", " ’") };
    });

  function path(points: TrendPoint[]) {
    const line = points.map((point, i) => {
      const px = x(point.key);
      const py = y(point.value);
      if (!i || point.season !== points[i - 1].season ||
          (seasonal && Number(point.key) !== Number(points[i - 1].key) + 1)) {
        return `M${px} ${py}`;
      }
      return kind === "best" ? `H${px}V${py}` : `L${px} ${py}`;
    }).join(" ");
    return kind === "best" && points.length ? line + " H" + right : line;
  }

  return (
    <figure className={styles.chart}>
      <figcaption>{title}</figcaption>
      <svg ref={svg} width="100%" height={height} role="img" aria-label={title}
        onClick={event => {
          const px = event.clientX - event.currentTarget.getBoundingClientRect().left;
          setIndex(keys.reduce((best, key, i) =>
            Math.abs(x(key) - px) < Math.abs(x(keys[best]) - px) ? i : best, 0));
        }}>
        {scores.map(score => (
          <g key={score}>
            <line x1={left} x2={right} y1={y(score)} y2={y(score)} stroke="#294065" />
            <text x={left - 7} y={y(score) + 4} textAnchor="end">{score}</text>
          </g>
        ))}
        {labels.map(({ x, text }, i) => (
          <text key={i} x={Math.min(x, width - 28)} y={256} textAnchor="middle">{text}</text>
        ))}
        <line x1={x(selected)} x2={x(selected)} y1={16} y2={235}
          stroke="#ffdf9e" strokeDasharray="4 4" />
        {series.map(({ id, points }, i) => (
          <g key={id} color={players[i].color}>
            {kind !== "games" && <path d={path(points)} stroke="currentColor" strokeWidth="2"
              fill="none" strokeLinejoin="round" />}
            {points.map((point, j) => (
              <circle key={j} cx={x(point.key)} cy={y(point.value)}
                r={point.key === selected ? 5 : seasonal ? 4 : 3}
                fill={point.carriedFrom ? "#081837" : "currentColor"}
                stroke={point.key === selected ? "#fff1cf" : "currentColor"}
                strokeWidth={point.key === selected ? 1.5 : 0.7} />
            ))}
          </g>
        ))}
      </svg>
      <div className={styles.nav}>
        <button className={base.action} disabled={!index} onClick={() => setIndex(index - 1)}>← Previous</button>
        <strong>{seasonal ? "Season " + selected : fullDate.format(Date.parse(selected))}</strong>
        <button className={base.action} disabled={index === keys.length - 1}
          onClick={() => setIndex(index + 1)}>Next →</button>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {series.map(({ id, points }, i) => {
          const visible = points.filter(p => p.key === selected);
          if (!visible.length && !seasonal) return null;
          return (
            <div className={styles.detail} key={id}>
              <strong style={{ color: players[i].color }}>{players[i].name}</strong>
              <div>{visible.length ? visible.map((point, j) =>
                <span key={j}>{detail(point, kind)}</span>) : "—"}</div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
