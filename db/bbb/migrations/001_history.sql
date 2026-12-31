-- Manual, once only. An existing bbb schema must stop this transaction.
begin;
create schema bbb;

create table bbb.players (
  id text primary key check (btrim(id) <> ''),
  display_name text not null check (btrim(display_name) <> ''),
  created_at timestamptz not null default now()
);

create table bbb.seasons (
  id smallint primary key check (id > 0),
  created_at timestamptz not null default now()
);

create table bbb.bowling_sessions (
  id text primary key check (btrim(id) <> ''),
  season_id smallint not null references bbb.seasons(id),
  session_date date not null,
  created_at timestamptz not null default now(),
  unique (season_id, session_date)
);

create table bbb.game_scores (
  id text primary key check (btrim(id) <> ''),
  player_id text not null references bbb.players(id),
  session_id text not null references bbb.bowling_sessions(id),
  game_number smallint check (game_number > 0),
  score smallint not null check (score between 0 and 300),
  worksheet text not null check (btrim(worksheet) <> ''),
  cell text not null check (cell ~ '^[A-Z]+[1-9][0-9]*$'),
  created_at timestamptz not null default now(),
  unique (worksheet, cell)
);

-- PostgreSQL creates indexes in the owning table's schema.
create index scores_by_session on bbb.game_scores (session_id, game_number);
create index scores_by_player on bbb.game_scores (player_id, session_id);

alter table bbb.players enable row level security;
alter table bbb.seasons enable row level security;
alter table bbb.bowling_sessions enable row level security;
alter table bbb.game_scores enable row level security;

-- Clear any inherited creation-time grants on these new objects only.
revoke all on schema bbb from public, anon, authenticated, service_role;
revoke all on table bbb.players, bbb.seasons, bbb.bowling_sessions, bbb.game_scores
  from public, anon, authenticated, service_role;
grant usage on schema bbb to service_role;
grant select on table bbb.players, bbb.seasons, bbb.bowling_sessions, bbb.game_scores
  to service_role;
commit;
