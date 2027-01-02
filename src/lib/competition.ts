import type { GameScore } from "../types/history";

export type Teams = [string[], string[]];
export type Rules = {
  bestN?: number; // Omit to count all games on each lane.
  handicap?: [number, number]; // Omit when disabled.
};
export type Score = Pick<GameScore, "playerId" | "score">;

export type Entry = Score | {playerId:string; didNotBowl:true};

function checkRoster(ids: string[]) {
  if (ids.length < 2 || new Set(ids).size !== ids.length || ids.some(id => !id.trim())) {
    throw new Error("Select at least two distinct players");
  }
}

function checkPins(pins: number) {
  if (!Number.isInteger(pins) || pins < 0 || pins > 300) throw new Error("Invalid pins");
}

function checkRules({ bestN, handicap }: Rules, smallerLane: number) {
  if (bestN !== undefined && (!Number.isInteger(bestN) || bestN < 1 || bestN > smallerLane)) {
    throw new Error("Invalid best N");
  }
  if (handicap !== undefined) {
    checkPins(handicap[0]);
    checkPins(handicap[1]);
  }
}

export function validateTeams(roster: string[], teams: Teams, rules: Rules = {}) {
  checkRoster(roster);
  const assigned = teams.flat();
  const smaller = Math.min(teams[0].length, teams[1].length);
  if (!smaller || assigned.length !== roster.length || !roster.every(id => assigned.includes(id))) {
    throw new Error("Assign every attendee exactly once across both lanes");
  }
  checkRules(rules, smaller);
}

export function randomTeams(roster: string[], random = Math.random): Teams {
  checkRoster(roster);
  const shuffled = [...roster];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const split = Math.ceil(shuffled.length / 2);
  return [shuffled.slice(0, split), shuffled.slice(split)];
}

export function estimatedAverages(roster: string[], history: Score[]) {
  checkRoster(roster);
  if (!history.length) throw new Error("No history available. Use manual or random teams.");
  const stats = new Map<string, { pins: number; games: number }>();
  let clubPins = 0;
  for (const { playerId, score } of history) {
    checkPins(score);
    clubPins += score;
    const row = stats.get(playerId) ?? { pins: 0, games: 0 };
    row.pins += score;
    row.games++;
    stats.set(playerId, row);
  }
  return new Map(roster.map(id => {
    const row = stats.get(id);
    return [id, row ? row.pins / row.games : clubPins / history.length];
  }));
}

// Both projections and actual scores count the highest N, breaking cutoff
// ties by ID only to identify the counted rows. Handicaps apply after selection.
function counted(ids: string[], pins: Map<string, number>, bestN?: number) {
  const players = [...ids].sort((a,b) => pins.get(b)! - pins.get(a)! || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, bestN);
  return { players, pins: players.reduce((total,id) => total + pins.get(id)!, 0) };
}

export function balancedTeams(roster: string[], history: Score[], bestN?: number): Teams {
  return balanceEstimates(roster, estimatedAverages(roster, history), bestN);
}

export function projectedPins(ids: string[], averages: Map<string, number>, bestN?: number, allowance = 0) {
  return counted(ids, averages, bestN).pins + allowance;
}

export function balanceEstimates(roster: string[], averages: Map<string, number>, bestN?: number): Teams {
  checkRoster(roster);
  if (roster.some(id => !averages.has(id))) throw new Error("Missing player average");
  const ids = [...roster].sort();
  const limit = Math.ceil(ids.length / 2);
  checkRules({ bestN }, Math.floor(ids.length / 2));
  // Exhaustive search is intended for a two-lane group. Bound server work.
  if (ids.length > 22) throw new Error("Use random or manual teams for more than 22 attendees");
  const left = [ids[0]], right: string[] = [];
  let best: Teams | undefined;
  let gap = Infinity;
  function search(index: number) {
    if (index === ids.length) {
      const delta = Math.abs(counted(left, averages, bestN).pins - counted(right, averages, bestN).pins);
      // Sorted traversal wins numerical ties, including floating-point noise.
      if (delta < gap - 1e-10) {
        gap = delta;
        best = [[...left], [...right]];
      }
      return;
    }
    for (const lane of [left, right]) {
      if (lane.length === limit) continue;
      lane.push(ids[index]);
      search(index + 1);
      lane.pop();
    }
  }
  search(1);
  return best!;
}

function winner([a,b]: number[]) {
  return a === b ? null : a > b ? 1 : 2;
}

// A null winner is a tie only when the game was contested.
export function standings(teams: Teams, games: Entry[][], rules: Rules = {}) {
  const roster = teams.flat();
  validateTeams(roster, teams, rules);
  const totals = [0,0];
  const stats = new Map(roster.map(id => [id, { pins: 0, high: 0, games: 0 }]));
  const results = games.map(game => {
    const entries = new Map(game.map(g => [g.playerId,g]));
    if (game.length !== roster.length || !roster.every(id => entries.has(id))) {
      throw new Error("Incomplete or duplicate game scores");
    }
    const pins = new Map<string,number>();
    for (const entry of game) {
      if ("didNotBowl" in entry) {
        if (entry.didNotBowl !== true || "score" in entry) throw new Error("Invalid absence");
        continue;
      }
      const {playerId,score}=entry;
      checkPins(score);
      pins.set(playerId,score);
      const stat = stats.get(playerId)!;
      stat.games++;
      stat.pins += score;
      stat.high = Math.max(stat.high, score);
    }
    if (!pins.size) throw new Error("Empty game");
    const active=teams.map(ids=>ids.filter(id=>pins.has(id)));
    const smaller=Math.min(active[0].length,active[1].length);
    const contested=smaller>0;
    const bestN=rules.bestN && contested ? Math.min(rules.bestN,smaller) : undefined;
    const lanes = active.map((ids,i) => {
      const raw = counted(ids, pins, bestN);
      const adjusted = contested ? raw.pins + (rules.handicap?.[i] ?? 0) : 0;
      totals[i] += adjusted;
      return { ...raw, adjusted };
    });
    const high = Math.max(...pins.values());
    return { lanes, contested, bestN, winner: contested ? winner(lanes.map(l => l.adjusted)) : null,
      highPlayers: roster.filter(id => pins.get(id) === high), cumulative: [...totals] };
  });
  const players = Array.from(stats, ([playerId, row]) => ({
    playerId, high: row.games ? row.high : null, average: row.games ? row.pins / row.games : null,
  }));
  const contested=results.some(g=>g.contested);
  return { results, totals, contested, winner: contested ? winner(totals) : null, players };
}

export const HANDICAP_THRESHOLD = 20;
export const HANDICAP_PERCENTAGE = 0.5;

// Inputs are unrounded projected pins under the active counting rule.
export function recommendHandicap(left: number, right: number): [number, number] {
  const gap = Math.abs(left - right);
  if (gap <= HANDICAP_THRESHOLD) return [0, 0];
  const pins = Math.min(300, 5 * Math.round(gap * HANDICAP_PERCENTAGE / 5));
  return left < right ? [pins, 0] : [0, pins];
}

// Zero means all. Preserve an explicit preference while both lanes remain uneven.
export function countingForTeams(teams: Teams, preference?: number) {
  const [left, right] = teams.map(team => team.length);
  if (left === right || !left || !right) return 0;
  return Math.min(left, right, preference ?? Infinity);
}
