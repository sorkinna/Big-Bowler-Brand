import { z } from "zod";
import { photoRequest } from "@/lib/photos.server";
import type { NextRequest } from "next/server";
import {
  listResumableCompetitions, loadCompetition, runCompetitionCommand, setupOptions, type Commands,
} from "@/lib/competition.server";

type Context = { params: Promise<{ path: string[] }> };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const integer = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const invalid = (status = 400) => Response.json({ error: "Invalid competition request." },
  { status, headers: { "Cache-Control": "private, no-store" } });
type Fields = Record<string, unknown>;
function exact(value: unknown, keys: string): value is Fields {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.split(" ").length && keys.split(" ").every(k => Object.hasOwn(value,k));
}

export async function GET(request: NextRequest, context: Context) {
  const { path } = await context.params;
  if (path.length === 1 && path[0] === "landing") return setupOptions(request, true);
  if (path.length === 1 && path[0] === "options") return setupOptions(request);
  if (path[0] === "nights") {
    if (path.length === 1) return listResumableCompetitions(request);
    if (path.length === 2 && uuid.test(path[1])) return loadCompetition(request, path[1]);
  }
  return invalid(404);
}

async function readBody(request: NextRequest, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return invalid(413);
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    return invalid();
  }
}

function validSetup(b: Fields): b is Omit<Commands["update_setup"], "night"> {
  if (!exact(b, "expected roster method mode take_n enabled pins1 pins2") ||
      !integer(b.expected, 0, 2147483646) || !Array.isArray(b.roster) ||
      (b.method !== "manual" && b.method !== "random" && b.method !== "balanced") ||
      typeof b.enabled !== "boolean" || !integer(b.pins1, 0, 300) || !integer(b.pins2, 0, 300) ||
      (!b.enabled && (b.pins1 || b.pins2))) return false;

  const seen = new Set<string>();
  const sizes = [0, 0];
  for (const entry of b.roster) {
    if (!exact(entry, "playerId lane")) return false;
    const { playerId, lane } = entry;
    if (typeof playerId !== "string" || !playerId.trim() || seen.has(playerId)) return false;
    seen.add(playerId);
    if (lane === null) continue;
    if (lane !== 1 && lane !== 2) return false;
    sizes[lane - 1]++;
  }
  return b.mode === "all" ? b.take_n === null :
    sizes[0] !== sizes[1] && b.mode === "best" && integer(b.take_n, 1, Math.min(...sizes));
}

const playerId=z.string().min(1).max(256);
const submission=z.strictObject({
  confirmed_draft_games:z.number().int().min(2).max(32767).optional(),
  expected:z.number().int().min(0).max(2147483646),
  games:z.array(z.array(z.union([
    z.strictObject({playerId,score:z.number().int().min(0).max(300)}),
    z.strictObject({playerId,didNotBowl:z.literal(true)}),
  ])).min(2).refine(game=>game.some(e=>"score" in e) &&
    new Set(game.map(e=>e.playerId)).size===game.length)).min(1).max(32767),
}).refine(body=>body.confirmed_draft_games===undefined || body.confirmed_draft_games>body.games.length);

async function mutate(request: NextRequest, context: Context) {
  const host = request.headers.get("host");
  const protocol = process.env.NODE_ENV === "production" ? "https:" : request.nextUrl.protocol;
  if (!host || request.headers.get("origin") !== protocol + "//" + host ||
      request.headers.get("content-type") !== "application/json") return invalid(403);
  const { path } = await context.params;
  const [resource,id,action] = path;
  const postNight = path.length === 3 && resource === "nights" && request.method === "POST";
  const b = await readBody(request, postNight && action==="photos" ? 4100000 : postNight && action==="submit" ? 1_048_576 : 16384);
  if (b instanceof Response) return b;
  const put = request.method === "PUT";
  if (!uuid.test(id)) return invalid();
  if (postNight && action==="submit") {
    const parsed=submission.safeParse(b);
    if(!parsed.success)return invalid();
    return runCompetitionCommand(request,"submit_results",{night:id,...parsed.data});
  }
  if (postNight && (action==="photos" || action==="alias")) return photoRequest(request,id,b,action==="alias");
  if (put && resource === "nights" && action === "games" && path.length === 4) {
    const game = Number(path[3]);
    if (!integer(game, 1, 32767) || String(game) !== path[3] ||
        !exact(b, "expected mode scores") || !integer(b.expected, 0, 2147483646) ||
        (b.mode !== "save" && b.mode !== "correct") || !Array.isArray(b.scores) ||
        b.scores.length < 2) return invalid();
    const scores = [];
    const seen = new Set<string>();
    for (const row of b.scores) {
      if (!exact(row, "playerId score") || typeof row.playerId !== "string" ||
          !row.playerId.trim() || seen.has(row.playerId) || !integer(row.score, 0, 300)) return invalid();
      seen.add(row.playerId);
      scores.push({ playerId: row.playerId, score: row.score });
    }
    // The RPC checks exact roster coverage under the same lock as the write.
    return runCompetitionCommand(request, b.mode === "save" ? "save_game" : "correct_game",
      { night: id, expected: b.expected, game, scores });
  }
  if (path.length > 3) return invalid();
  if (put && path.length === 2 && resource === "players" && exact(b,"name") &&
      typeof b.name === "string" && b.name.trim() && b.name.length <= 80) {
    return runCompetitionCommand(request,"register_player",{ request_id:id, player_name:b.name.trim() });
  }
  if (resource !== "nights") return invalid(404);
  if (put && path.length === 2 && exact(b,"date") && typeof b.date === "string" && /^\d{4}-\d\d-\d\d$/.test(b.date) &&
      Number.isFinite(Date.parse(b.date)) && new Date(b.date).toISOString().slice(0,10) === b.date) {
    return runCompetitionCommand(request,"create_club_night",{
      night:id, local_date:b.date,
    });
  }
  if (!b || typeof b !== "object" || !("expected" in b) || !integer(b.expected,0,2147483646)) return invalid();
  const change = { night:id, expected:b.expected };
  if (put && action === "setup" && validSetup(b)) return runCompetitionCommand(request,"update_setup",{...b,night:id});
  if (!put && exact(b,"expected")) {
    if (action === "start") return runCompetitionCommand(request,"start_competition",change);
    if (action === "cancel") return runCompetitionCommand(request,"cancel_competition",change);
  }
  return invalid();
}

export { mutate as POST, mutate as PUT };
