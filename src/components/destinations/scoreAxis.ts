// Pad both extremes, then expand tightly grouped averages around their midpoint.
export function scoreAxis(values: number[]) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = high - low <= 60 ? 10 : high - low <= 130 ? 20 : 50;
  const start = Math.max(0, Math.floor((low - 5) / step) * step);
  const end = Math.min(300, Math.ceil((high + 5) / step) * step);
  const range = Math.max(50, end - start);
  const centered = Math.round(((low + high - range) / 2) / step) * step;
  const bottom = range === end - start ? start : Math.max(0, Math.min(300 - range, centered));
  const ticks = Array.from({ length: range / step + 1 }, (_, i) => bottom + step * i);
  return { ticks, y: (score: number) => 235 - (score - bottom) / range * 219 };
}
