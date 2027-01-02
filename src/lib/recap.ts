import type { BowlingHistory } from "../types/history";
import type { NightSnapshot } from "./competition.server";
import type { standings } from "./competition";

// Both publication RPCs (003 and 006) use competition-{night UUID}-{game}-{player}.
// Project only the night reference from the existing member-only setup snapshot.
export function completedNights(history: BowlingHistory) {
  const ids = new Map<string,string>();
  for (const score of history.gameScores) {
    if (ids.has(score.sessionId)) continue;
    const match = /^competition-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})-/.exec(score.id);
    if (match) ids.set(score.sessionId,match[1]);
  }
  return history.sessions.flatMap(session => {
    const id = ids.get(session.id);
    return id ? [{id, date:session.date, season:session.season}] : [];
  }).sort((a,b)=>b.date.localeCompare(a.date));
}

export function buildRecap(night: NightSnapshot, history: BowlingHistory, team: ReturnType<typeof standings>) {
  if (night.state !== "finalized" || !night.games.length) throw Error("No finalized results");
  const earlier = new Set(history.sessions.filter(s=>s.date < night.date).map(s=>s.id));
  const prior = new Map<string,{games:number; pins:number; high:number}>();
  for (const score of history.gameScores) {
    if (!earlier.has(score.sessionId)) continue;
    const row = prior.get(score.playerId) ?? {games:0,pins:0,high:0};
    row.games++;
    row.pins += score.score;
    row.high = Math.max(row.high,score.score);
    prior.set(score.playerId,row);
  }

  const columns = night.games.map(g=>new Map(g.scores.map(s=>[s.playerId,s.score])));
  let total = 0, count = 0;
  const players = night.participants.flatMap(({playerId,displayName})=>{
    const scores = columns.map(column=>column.get(playerId) ?? null);
    const played = scores.filter(score=>score !== null);
    if (!played.length) return [];
    const pins = played.reduce((sum,value)=>sum+value,0);
    total += pins;
    count += played.length;
    const games = played.length;
    const high = Math.max(...played);
    const old = prior.get(playerId);
    // Subtract as fractions so mathematically equal improvements tie.
    const delta = old ? (pins*old.games-old.pins*games)/(games*old.games) : null;
    return [{playerId,displayName,scores,games,pins,average:pins/games,high,delta,
      record:!!old && high>old.high}];
  }).sort((a,b)=>b.average-a.average || a.displayName.localeCompare(b.displayName));

  const lanes = team.totals.map((pins,i)=>({
    pins, wins:team.results.filter(g=>g.winner===i+1).length,
    roster:night.participants.filter(p=>p.lane===i+1).map(p=>p.displayName),
  }));
  return {
    total, average:total/count, players, lanes,
    high:Math.max(...players.map(p=>p.high)),
    improvement:Math.max(0,...players.map(p=>p.delta ?? 0)),
    margin:Math.abs(team.totals[0]-team.totals[1]),
  };
}

export type RecapNight = NightSnapshot & {
  recap:ReturnType<typeof buildRecap>;
  standings:ReturnType<typeof standings>;
};
