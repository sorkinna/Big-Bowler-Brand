import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const directory = new URL("../data/normalized/", import.meta.url);

// Pin this one-time baseline to the independently verified export after player exclusions.
// A changed workbook needs reconciliation and a fresh review before seeding.
export function baseline() {
  const json = readFileSync(new URL("history.json", directory));
  assert.equal(createHash("sha256").update(json).digest("hex"),
    "9fd26d83e4914568a5232424b4060b65e3149180d24b2a5167988f0183a87eaa",
    "Historical snapshot changed. Reconcile the workbook and verify before proceeding.");
  const history = JSON.parse(json);
  const { players, sessions, gameScores } = history;
  const pins = gameScores.reduce((sum, game) => sum + game.score, 0);
  assert.deepEqual([
    players.length, new Set(sessions.map(s => s.season)).size, sessions.length,
    gameScores.length, pins, (pins / gameScores.length).toFixed(2),
    Math.max(...gameScores.map(g => g.score)), gameScores.filter(g => g.gameNumber === null).length,
  ], [18, 5, 34, 721, 98781, "137.01", 236, 3]);
  return history;
}

// Identical IDs may be skipped only if all historical fields match.
// EXCEPT compares NULL game numbers as equal. Other unique conflicts abort.
function insert(table, fields, rows) {
  const names = fields.split(", ").map(field => field.split(" ")[0]).join(", ");
  const payload = JSON.stringify(rows).replaceAll("'", "''");
  return `
do $seed$
declare
  source_rows jsonb := '${payload}'::jsonb;
begin
  insert into bbb.${table} (${names})
    select * from jsonb_to_recordset(source_rows) as src(${fields})
    on conflict (id) do nothing;
  if exists (
    select * from jsonb_to_recordset(source_rows) as src(${fields})
    except select ${names} from bbb.${table}
  ) then
    raise exception 'Conflicting bbb.${table} history. Reconcile manually.';
  end if;
end
$seed$;`;
}

export function renderSeed({ players, sessions, gameScores }) {
  const excluded = new Set(["player-jayla", "player-banks"]);
  assert(!players.some(p => excluded.has(p.id)), "Permanently excluded player in seed");
  assert(!gameScores.some(g => excluded.has(g.playerId)), "Score for permanently excluded player in seed");
  const seasons = [...new Set(sessions.map(s => s.season))];
  return [
    "begin;",
    "lock table bbb.players, bbb.seasons, bbb.bowling_sessions, bbb.game_scores in share row exclusive mode nowait;",
    insert("players", "id text, display_name text",
      players.map(p => ({ id: p.id, display_name: p.displayName }))),
    insert("seasons", "id smallint", seasons.map(id => ({ id }))),
    insert("bowling_sessions", "id text, season_id smallint, session_date date",
      sessions.map(s => ({ id: s.id, season_id: s.season, session_date: s.date }))),
    insert("game_scores",
      "id text, player_id text, session_id text, game_number smallint, score smallint, worksheet text, cell text",
      gameScores.map(g => ({
        id: g.id, player_id: g.playerId, session_id: g.sessionId, game_number: g.gameNumber,
        score: g.score, worksheet: g.worksheet, cell: g.cell,
      }))),
    "commit;\n",
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const sql = renderSeed(baseline());
  if (!args.length || args.join(" ") === "--dry-run") {
    console.log("Local snapshot verified. No SQL file written and no database contacted.");
  } else {
    assert.deepEqual(args, ["--write-sql", "--owner-confirmed-years=2022-2026"],
      "SQL generation requires the owner's confirmed 2022–2026 calendar.");
    writeFileSync(new URL("seed.sql", directory), sql, { mode: 0o600, flag: "wx" });
    console.log("Private data/normalized/seed.sql prepared for manual review only.");
  }
}
