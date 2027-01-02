import type { NightSnapshot } from "./competition.server";
import type { PhotoSource } from "./photo-scores";
import type { Entry } from "./competition";

// Each array position is a game. Sparse cells use stable roster IDs, never names.
// Keep photo evidence and review decisions local to the open editor.
export type Cells = Partial<Record<string, string | null>>;
export type ReviewDraft = {
  games: Cells[];
  sources?: PhotoSource[];
  warnings: string[];
  unresolved: { game: number; lane: 1 | 2; name: string; value: string }[];
};
export type SavedResults = Pick<NightSnapshot, "games" | "revision">;
export const MAX_GAMES = 32767; // PostgreSQL smallint

// Only explicit removals authorize a shorter matrix. Adding games back is safe.
export type Removal = { revision:number; original:number; remaining:number };
export function replacementIntent(saved:SavedResults, count:number, removal?:Removal) {
  if (count >= saved.games.length) return {};
  if (!removal || removal.revision !== saved.revision || removal.original !== saved.games.length ||
      count < removal.remaining || count < 1) return null;
  return { confirmed_draft_games:saved.games.length };
}

export function initialReview(saved: SavedResults): ReviewDraft {
  const games:Cells[] = saved.games.map(game => Object.fromEntries([
    ...game.scores.map(({ playerId, score }) => [playerId, String(score)]),
    ...(game.absent??[]).map(id=>[id,null]),
  ]));
  return { games: games.length ? games : [{}, {}, {}], warnings: [], unresolved: [] };
}

export function parseScore(value?: string|null) {
  if (!value) return null;
  return /^\d{1,3}$/.test(value) && Number(value) <= 300 ? Number(value) : undefined;
}

export function completeGame(cells: Cells, roster: string[]): Entry[] | null {
  const scores: Entry[] = [];
  for (const playerId of roster) {
    if(cells[playerId]===null){
      scores.push({playerId,didNotBowl:true});
      continue;
    }
    const score = parseScore(cells[playerId]);
    if (score == null) return null;
    scores.push({ playerId, score });
  }
  return scores.some(e=>"score" in e)?scores:null;
}

export function mergePhotos(draft:ReviewDraft,games:Cells[],incoming:PhotoSource[]):ReviewDraft {
  const next=games.map(g=>({...g}));
  for(const {monitor,map} of incoming){
    monitor.players.forEach((p,k)=>p.scores.forEach((score,j)=>{
      const i=map.numbers[j]-1;
      const id=map.ids[k];
      // Never reinterpret an existing genuine zero from a draft or manual edit.
      if(score===0 && games[i]?.[id]==="0" && parseScore(draft.games[i]?.[id])!==0)
        next[i][id]=null;
    }));
  }
  // A rescan of the same roster and game columns replaces stale display
  // readings. Other pages and partially overlapping groups remain independent.
  const pageKey=({map}:PhotoSource)=>JSON.stringify([map.lane,map.numbers,[...map.ids].sort()]);
  const replaced=new Set(incoming.map(pageKey));
  const previous=(draft.sources??[]).filter(s=>!replaced.has(pageKey(s)));
  return {...draft,games:next,sources:[...previous,...incoming]};
}

export function reviewMatrix(draft:ReviewDraft, roster:string[]){
  return draft.games.map(game=>completeGame(game,roster));
}

export function matchesSaved(entries:Entry[]|null,game?:SavedResults["games"][number]){
  return !!entries && !!game && entries.length===game.scores.length+(game.absent?.length??0) &&
    entries.every(e=>"score" in e ? game.scores.some(s=>s.playerId===e.playerId && s.score===e.score)
      : game.absent?.includes(e.playerId));
}

export type Receipt = {players:number; games:number; scores:number};
