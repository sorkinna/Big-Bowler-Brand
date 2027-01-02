import "server-only";
import { buildRecap, completedNights } from "./recap";
import type { NextRequest } from "next/server";
import { createAuth } from "./auth.server";
import { createBbbServiceClient, loadSupabaseHistory } from "./supabase.server";
import { estimatedAverages, standings, type Entry, type Score } from "./competition";

type Change = { night: string; expected: number };
type Game = Change & { game: number; scores: Score[] };
export type Commands = {
  register_player: { request_id: string; player_name: string };
  create_season: { season: number };
  create_club_night: { night: string; local_date: string };
  update_setup: Change & {
    roster: { playerId: string; lane: 1 | 2 | null }[];
    method: "manual" | "random" | "balanced";
    mode: "all" | "best"; take_n: number | null;
    enabled: boolean; pins1: number; pins2: number;
  };
  start_competition: Change;
  save_game: Game;
  correct_game: Game;
  cancel_competition: Change;
  submit_results: Change & {games:Entry[][]; confirmed_draft_games?:number};
};

const access = {
  register_player: "administrator", create_season: "administrator",
  create_club_night: "member", cancel_competition: "administrator",
  update_setup: "member",
  start_competition: "member", save_game: "member", correct_game: "member",
  submit_results: "member",
} as const satisfies Record<keyof Commands, "member" | "administrator">;

// Internal only. Each handler must select a fixed command, validate its
// input and enforce same-origin/CSRF rules before dispatching. Never proxy RPCs.
export async function runCompetitionCommand<K extends keyof Commands>(
  request: NextRequest, command: K, input: Commands[K],
) {
  const auth = createAuth(request);
  try {
    if (process.env.BBB_HISTORY_PROVIDER !== "supabase") {
      return auth.reply({ error: "Competition writes disabled" }, 503);
    }
    if (!Object.hasOwn(access, command)) return auth.reply({ error: "Unknown command" }, 400);
    const actor = await auth.authorize(access[command]);
    if (actor instanceof Response) return actor;
    const client = createBbbServiceClient();
    const args = { ...input, actor: actor.userId };
    const { data, error } = await client.rpc(command, args);
    if (!error) return auth.reply({ result: data });
    if (error.code === "42501") return auth.reply({ error: "Access denied" }, 403);
    if (error.message === "Session already exists" || (command === "create_club_night" && error.code === "23505")) {
      return auth.reply({ error: "A night already exists for this season and date." }, 409);
    }
    if (error.code === "23505" || error.message === "Stale revision") {
      return auth.reply({ error: "Conflict. Reload the night." }, 409);
    }
    if (/^(22|23|P000)/.test(error.code)) return auth.reply({ error: "Invalid competition change" }, 400);
  } catch {
    // Do not expose database or session details.
  }
  return auth.reply({ error: "Competition unavailable" }, 503);
}

export type NightSummary = {
  id: string; season: number; date: string; revision: number;
  state: "setup" | "in_progress";
};
export type NightSnapshot = Omit<NightSummary, "state"> & {
  state: NightSummary["state"] | "cancelled" | "finalized";
  settings: {
    assignment: "manual" | "random" | "balanced";
    counting: "all" | "best"; bestN: number | null; handicap: [number, number] | null;
  };
  participants: { playerId: string; displayName: string; lane: 1 | 2 | null }[];
  games: { gameNumber: number; scores: Score[]; absent?: string[] }[];
};

function withStandings(snapshot: NightSnapshot) {
  const { games, participants, settings } = snapshot;
  const lane = (number: number) => participants.filter(p => p.lane === number).map(p => p.playerId);
  return {
    ...snapshot,
    standings: games.length ? standings([lane(1), lane(2)], games.map(g => [
      ...g.scores, ...(g.absent??[]).map(playerId=>({playerId,didNotBowl:true as const})),
    ]), {
      bestN: settings.bestN ?? undefined,
      handicap: settings.handicap ?? undefined,
    }) : null,
  };
}

// The caller supplies only the night ID. SQL scopes both reads to the verified actor.
async function readCompetition(request: NextRequest, night: string | null) {
  const auth = createAuth(request);
  try {
    if (process.env.BBB_HISTORY_PROVIDER !== "supabase") {
      return auth.reply({ error: "Competition reads disabled" }, 503);
    }
    const actor = await auth.authorize("member");
    if (actor instanceof Response) return actor;
    const client = createBbbServiceClient();
    const { data, error } = night === null
      ? await client.rpc("list_resumable_competitions", { actor: actor.userId })
      : await client.rpc("load_competition", { actor: actor.userId, night });
    if (error?.code === "42501") return auth.reply({ error: "Access denied" }, 403);
    if (error?.code === "22P02") return auth.reply({ error: "Invalid competition ID" }, 400);
    if (!error && data && Array.isArray(data) === (night === null)) {
      const result: NightSummary[] | NightSnapshot = data;
      if (Array.isArray(result)) return auth.reply({result});
      const detail = withStandings(result);
      if (detail.state === "finalized" && detail.standings) {
        const recap = buildRecap(detail, await loadSupabaseHistory(), detail.standings);
        return auth.reply({result:{...detail,recap}});
      }
      return auth.reply({result:detail});
    }
  } catch {
    // Never return internal session or database errors.
  }
  return auth.reply({ error: "Competition unavailable" }, 503);
}

export function listResumableCompetitions(request: NextRequest) {
  return readCompetition(request, null);
}

export function loadCompetition(request: NextRequest, night: string) {
  return readCompetition(request, night);
}

export type SetupOptions = {
  completed: ReturnType<typeof completedNights>;
  admin: boolean;
  players: { id: string; displayName: string; average: number | null; provisional: boolean }[];
};

export type Landing = { options: SetupOptions; nights: NightSummary[] };

export async function setupOptions(request: NextRequest, includeNights = false) {
  const auth = createAuth(request);
  try {
    const actor = await auth.authorize("member");
    if (actor instanceof Response) return actor;
    if (process.env.BBB_HISTORY_PROVIDER !== "supabase") {
      return auth.reply({ error: "Competition requires Supabase." }, 503);
    }
    const admin = actor.role === "administrator";
    // Both reads depend on verified membership, but neither depends on the other.
    const [history, list] = await Promise.all([
      loadSupabaseHistory(),
      includeNights ? createBbbServiceClient().rpc("list_resumable_competitions", {actor: actor.userId}) : null,
    ]);
    if (list?.error?.code === "42501") return auth.reply({error:"Access denied"},403);
    if (includeNights && (list?.error || !Array.isArray(list?.data))) {
      return auth.reply({error:"Competition unavailable"},503);
    }
    const played = new Set(history.gameScores.map(g => g.playerId));
    const averages = history.gameScores.length && history.players.length >= 2
      ? estimatedAverages(history.players.map(p => p.id), history.gameScores) : new Map<string, number>();
    const players = history.players.map(({ id, displayName }) => ({
      id, displayName, average: averages.get(id) ?? null, provisional: !played.has(id),
    })).sort((a,b) => a.displayName.localeCompare(b.displayName));
    const options: SetupOptions = { admin, players, completed:completedNights(history) };
    return auth.reply({ result: list ? {options, nights:list.data} satisfies Landing : options });
  } catch {
    return auth.reply({ error: "Setup unavailable" }, 503);
  }
}
