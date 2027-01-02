-- Manual, once after 001 and 002. Review the executing owner before approval.
begin;
set local search_path = '';
set local lock_timeout = '5s';
do $$
begin
  if current_user in ('anon','authenticated','service_role') or
     (select nspowner from pg_namespace where nspname='bbb') is distinct from current_user::regrole::oid
     or exists (select from pg_class where relnamespace = 'bbb'::regnamespace
                and relkind='r' and relowner <> current_user::regrole::oid) then
    raise exception 'Review BBB schema and table ownership';
  end if;
end $$;

alter table bbb.game_scores
  add column origin text not null default 'workbook',
  alter column worksheet drop not null,
  alter column cell drop not null,
  add constraint valid_score_source check (
    (origin='workbook' and worksheet is not null and cell is not null) or
    (origin='competition' and worksheet is null and cell is null and game_number is not null)
  );
create unique index competition_score_slot on bbb.game_scores(session_id,game_number,player_id)
  where origin='competition';

create table bbb.competition_nights (
  id uuid primary key,
  season_id smallint not null references bbb.seasons(id),
  club_date date not null check (club_date between date '0001-01-01' and date '9999-12-31'),
  scorekeeper_id uuid not null references bbb.accounts(user_id),
  initial_keeper_id uuid not null references bbb.accounts(user_id),
  state text not null default 'setup' check (state in ('setup','in_progress','cancelled','finalized')),
  revision integer not null default 0 check (revision >= 0),
  assignment text not null default 'manual' check (assignment in ('manual','random','balanced')),
  counting text not null default 'all' check (counting in ('all','best')),
  best_n integer check (best_n > 0),
  handicap_enabled boolean not null default false,
  lane1_pins smallint not null default 0 check (lane1_pins between 0 and 300),
  lane2_pins smallint not null default 0 check (lane2_pins between 0 and 300),
  published_session_id text unique references bbb.bowling_sessions(id),
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  keeper_changes jsonb not null default '[]',
  last_command jsonb,
  check ((counting='best') = (best_n is not null)),
  check (handicap_enabled or (lane1_pins=0 and lane2_pins=0)),
  check ((state='finalized') = (published_session_id is not null)),
  check ((state='finalized') = (finalized_at is not null))
);
create unique index active_night_date on bbb.competition_nights(season_id,club_date)
  where state <> 'cancelled';
create index keeper_nights on bbb.competition_nights(scorekeeper_id,state,club_date);

create table bbb.competition_participants (
  night_id uuid references bbb.competition_nights(id),
  player_id text references bbb.players(id),
  lane smallint check (lane in (1,2)),
  created_at timestamptz not null default now(),
  primary key (night_id,player_id)
);
create index participant_player on bbb.competition_participants(player_id);
create table bbb.competition_draft_scores (
  night_id uuid,
  game_number smallint check (game_number > 0),
  player_id text,
  score smallint not null check (score between 0 and 300),
  created_at timestamptz not null default now(),
  primary key (night_id,game_number,player_id),
  foreign key (night_id,player_id) references bbb.competition_participants(night_id,player_id)
);
alter table bbb.competition_nights enable row level security;
alter table bbb.competition_participants enable row level security;
alter table bbb.competition_draft_scores enable row level security;
revoke all on table bbb.competition_nights, bbb.competition_participants, bbb.competition_draft_scores
  from public, anon, authenticated, service_role;

-- Only the trusted server may supply actor IDs, obtained from Auth getUser().
-- Keep membership and role stable until the transaction finishes.
create function bbb._require_account(actor uuid, admin_only boolean) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from bbb.accounts where user_id=actor and (not admin_only or role='administrator') for share;
  if not found then raise insufficient_privilege using message='BBB permission required'; end if;
end $$;

create function bbb.register_player(actor uuid, request_id uuid, player_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare pid text := 'player-' || request_id::text;
begin
  perform bbb._require_account(actor,true);
  if length(btrim(player_name)) not between 1 and 80 or player_name ~ '[[:cntrl:]]' then
    raise exception 'Invalid display name';
  end if;
  insert into bbb.players(id,display_name) values(pid,btrim(player_name)) on conflict (id) do nothing;
  if not exists(select from bbb.players where id=pid and display_name=btrim(player_name)) then
    raise exception 'Conflicting registration';
  end if;
  return pid;
end $$;

create function bbb.create_season(actor uuid, season integer) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform bbb._require_account(actor,true);
  insert into bbb.seasons(id) values(season) on conflict (id) do nothing;
  return season;
end $$;

create function bbb.create_competition(actor uuid, night uuid, season integer, local_date date, keeper uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare n bbb.competition_nights;
begin
  perform bbb._require_account(actor,true);
  perform bbb._require_account(keeper,false);
  insert into bbb.competition_nights(id,season_id,club_date,scorekeeper_id,initial_keeper_id)
    values(night,season,local_date,keeper,keeper) on conflict (id) do nothing;
  select * into strict n from bbb.competition_nights where id=night for update;
  if (n.season_id,n.club_date,n.initial_keeper_id) is distinct from (season,local_date,keeper) then
    raise exception 'Conflicting competition';
  end if;
  if n.state <> 'finalized' and exists(select from bbb.bowling_sessions
      where season_id=season and session_date=local_date) then
    raise exception 'Session already exists';
  end if;
  return n.revision;
end $$;

-- Serialize every change. Reserve the revision inside the same transaction.
-- False means an exact replay of the last accepted request, including its actor.
create function bbb._advance(actor uuid, night uuid, expected integer, operation text, payload jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  n bbb.competition_nights;
  administrative boolean := operation in ('cancel','reassign');
  command jsonb := jsonb_build_array(actor,operation,payload);
begin
  select * into strict n from bbb.competition_nights where id=night for update;
  perform bbb._require_account(actor,administrative);
  if not administrative and n.scorekeeper_id <> actor then
    raise insufficient_privilege using message='Assigned keeper required';
  end if;
  if expected = n.revision-1 and command=n.last_command then return false; end if;
  if n.revision is distinct from expected then raise exception 'Stale revision'; end if;
  if n.state in ('cancelled','finalized') or
     (not administrative and (n.state='setup') <> (operation in ('setup','start'))) then
    raise exception 'Invalid state';
  end if;
  update bbb.competition_nights set revision=revision+1, last_command=command, updated_at=clock_timestamp()
    where id=night;
  return true;
end $$;

-- Arrays contain exactly {playerId, lane} or {playerId, score}. Reject JSON
-- strings for numbers and fractional values before any smallint conversion.
create function bbb._validate_entries(entries jsonb, field_name text) returns void
language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(entries) is distinct from 'array' or exists (
    select from jsonb_array_elements(entries) e
    where jsonb_typeof(e->'playerId') is distinct from 'string'
       or e is distinct from jsonb_build_object('playerId',e->'playerId',field_name,e->field_name)
       or (not (field_name='lane' and e->field_name='null'::jsonb) and
           (jsonb_typeof(e->field_name) <> 'number' or e->>field_name !~ '^[0-9]+$'))
  ) then raise exception 'Invalid entries'; end if;
end $$;

create function bbb.update_setup(actor uuid, night uuid, expected integer, roster jsonb,
  method text, mode text, take_n integer, enabled boolean, pins1 integer, pins2 integer)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if bbb._advance(actor,night,expected,'setup',jsonb_build_array(roster,method,mode,take_n,enabled,pins1,pins2)) then
    perform bbb._validate_entries(roster,'lane');
    update bbb.competition_nights set assignment=method,counting=mode,best_n=take_n,
      handicap_enabled=enabled,lane1_pins=pins1,lane2_pins=pins2 where id=night;
    delete from bbb.competition_participants where night_id=night;
    insert into bbb.competition_participants(night_id,player_id,lane)
      select night,e->>'playerId',(e->>'lane')::smallint from jsonb_array_elements(roster) e;
  end if;
  return expected+1;
end $$;

create function bbb.start_competition(actor uuid, night uuid, expected integer)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if bbb._advance(actor,night,expected,'start',null) then
    if (select count(*) <> count(lane) or
        least(count(*) filter(where lane=1),count(*) filter(where lane=2)) <
          (select coalesce(best_n,1) from bbb.competition_nights where id=night)
        from bbb.competition_participants where night_id=night) then
      raise exception 'Incomplete lanes or invalid best N';
    end if;
    update bbb.competition_nights set state='in_progress' where id=night;
  end if;
  return expected+1;
end $$;

create function bbb._write_game(actor uuid, night uuid, expected integer, game integer, scores jsonb, correction boolean)
returns integer language plpgsql set search_path = '' as $$
declare last_game integer;
begin
  if not bbb._advance(actor,night,expected,case when correction then 'correct' else 'save' end,
      jsonb_build_array(game,scores)) then return expected+1; end if;
  perform bbb._validate_entries(scores,'score');
  select coalesce(max(game_number),0) into last_game from bbb.competition_draft_scores where night_id=night;
  if game is null or game < 1 or (correction and game > last_game) or
     (not correction and game <> last_game+1) then raise exception 'Invalid game sequence'; end if;
  if jsonb_array_length(scores) <> (select count(*) from bbb.competition_participants where night_id=night)
    then raise exception 'Incomplete game'; end if;
  if correction then
    delete from bbb.competition_draft_scores where night_id=night and game_number=game;
  end if;
  -- Composite FK and primary key enforce exact roster coverage, including corrections.
  insert into bbb.competition_draft_scores(night_id,game_number,player_id,score)
    select night,game,e->>'playerId',(e->>'score')::smallint from jsonb_array_elements(scores) e;
  return expected+1;
end $$;

create function bbb.save_game(actor uuid, night uuid, expected integer, game integer, scores jsonb)
returns integer language sql security definer set search_path = '' as $$
  select bbb._write_game(actor,night,expected,game,scores,false)
$$;
create function bbb.correct_game(actor uuid, night uuid, expected integer, game integer, scores jsonb)
returns integer language sql security definer set search_path = '' as $$
  select bbb._write_game(actor,night,expected,game,scores,true)
$$;

create function bbb.cancel_competition(actor uuid, night uuid, expected integer)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if bbb._advance(actor,night,expected,'cancel',null) then
    update bbb.competition_nights set state='cancelled' where id=night;
  end if;
  return expected+1;
end $$;

create function bbb.reassign_scorekeeper(actor uuid, night uuid, expected integer, keeper uuid)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if bbb._advance(actor,night,expected,'reassign',to_jsonb(keeper)) then
    perform bbb._require_account(keeper,false);
    update bbb.competition_nights set
      keeper_changes=keeper_changes || jsonb_build_array(jsonb_build_object(
        'actor',actor,'previous',scorekeeper_id,'next',keeper,'at',updated_at,'revision',revision)),
      scorekeeper_id=keeper where id=night;
  end if;
  return expected+1;
end $$;

create function bbb.finalize_competition(actor uuid, night uuid, expected integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  n bbb.competition_nights;
  sid text;
  total bigint;
  games integer;
  copied bigint;
begin
  if not bbb._advance(actor,night,expected,'finalize',null) then
    return (select published_session_id from bbb.competition_nights where id=night);
  end if;
  select * into strict n from bbb.competition_nights where id=night;
  select count(*), max(game_number) into total,games from bbb.competition_draft_scores where night_id=night;
  if total=0 or total <> games * (select count(*) from bbb.competition_participants where night_id=night)
    then raise exception 'Incomplete night'; end if;
  sid := 's' || n.season_id || '-' || to_char(n.club_date,'YYYY-MM-DD');
  insert into bbb.bowling_sessions(id,season_id,session_date) values(sid,n.season_id,n.club_date);
  insert into bbb.game_scores(id,session_id,player_id,game_number,score,origin)
    select 'competition-' || night || '-' || game_number || '-' || player_id,
           sid,player_id,game_number,score,'competition'
    from bbb.competition_draft_scores where night_id=night;
  get diagnostics copied = row_count;
  if copied <> total then raise exception 'Publication count mismatch'; end if;
  update bbb.competition_nights set state='finalized', published_session_id=sid,finalized_at=clock_timestamp()
    where id=night;
  delete from bbb.competition_draft_scores where night_id=night;
  return sid;
end $$;

-- STABLE keeps membership, assignment, revision and scores on the caller's
-- statement snapshot. No row locks or account identifiers in either response.
create function bbb.list_resumable_competitions(actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare is_admin boolean;
begin
  select role='administrator' into is_admin from bbb.accounts where user_id=actor;
  if not found then raise insufficient_privilege using message='BBB membership required'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',n.id,'season',n.season_id,'date',n.club_date,'state',n.state,
      'revision',n.revision,'isScorekeeper',n.scorekeeper_id=actor
    ) order by n.club_date desc,n.id),'[]')
    from bbb.competition_nights n
    where n.state in ('setup','in_progress') and (is_admin or n.scorekeeper_id=actor)
  );
end $$;

create function bbb.load_competition(actor uuid, night uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  select jsonb_build_object(
    'id',n.id,'season',n.season_id,'date',n.club_date,'state',n.state,
    'revision',n.revision,'isScorekeeper',n.scorekeeper_id=actor,
    'settings',jsonb_build_object(
      'assignment',n.assignment,'counting',n.counting,'bestN',n.best_n,
      'handicap',case when n.handicap_enabled then jsonb_build_array(n.lane1_pins,n.lane2_pins) end
    ),
    'participants',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'playerId',p.player_id,'displayName',b.display_name,'lane',p.lane
      ) order by p.lane,p.player_id),'[]')
      from bbb.competition_participants p join bbb.players b on b.id=p.player_id
      where p.night_id=n.id
    ),
    'games',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'gameNumber',g.game_number,'scores',g.scores
      ) order by g.game_number),'[]')
      from (
        select s.game_number,jsonb_agg(jsonb_build_object(
          'playerId',s.player_id,'score',s.score
        ) order by s.player_id) as scores
        from (
          select game_number,player_id,score from bbb.competition_draft_scores
            where night_id=n.id and n.state<>'finalized'
          union all
          select game_number,player_id,score from bbb.game_scores
            where n.state='finalized' and session_id=n.published_session_id and origin='competition'
        ) s group by s.game_number
      ) g
    )
  ) into result
  from bbb.competition_nights n join bbb.accounts a on a.user_id=actor
  where n.id=night and (a.role='administrator' or n.scorekeeper_id=actor);
  -- Missing and inaccessible IDs are indistinguishable.
  if not found then raise insufficient_privilege using message='Competition unavailable'; end if;
  return result;
end $$;

-- Scalar JSON avoids REST row pagination. All projections share one statement snapshot.
create function bbb.history_snapshot() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'displayName',display_name) order by id),'[]') from bbb.players),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'season',season_id,'date',session_date) order by id),'[]') from bbb.bowling_sessions),
    'gameScores', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'playerId',player_id,'sessionId',session_id,
      'gameNumber',game_number,'score',score) order by id),'[]') from bbb.game_scores)
  )
$$;

-- Restrict only the exact new signatures, including helpers. No role or default ACL changes.
revoke all on function
  bbb._require_account(uuid,boolean), bbb._advance(uuid,uuid,integer,text,jsonb),
  bbb._validate_entries(jsonb,text), bbb._write_game(uuid,uuid,integer,integer,jsonb,boolean),
  bbb.register_player(uuid,uuid,text), bbb.create_season(uuid,integer),
  bbb.create_competition(uuid,uuid,integer,date,uuid),
  bbb.update_setup(uuid,uuid,integer,jsonb,text,text,integer,boolean,integer,integer),
  bbb.start_competition(uuid,uuid,integer), bbb.save_game(uuid,uuid,integer,integer,jsonb),
  bbb.correct_game(uuid,uuid,integer,integer,jsonb), bbb.cancel_competition(uuid,uuid,integer),
  bbb.reassign_scorekeeper(uuid,uuid,integer,uuid), bbb.finalize_competition(uuid,uuid,integer),
  bbb.list_resumable_competitions(uuid), bbb.load_competition(uuid,uuid), bbb.history_snapshot()
from public, anon, authenticated, service_role;
grant execute on function
  bbb.register_player(uuid,uuid,text), bbb.create_season(uuid,integer),
  bbb.create_competition(uuid,uuid,integer,date,uuid),
  bbb.update_setup(uuid,uuid,integer,jsonb,text,text,integer,boolean,integer,integer),
  bbb.start_competition(uuid,uuid,integer), bbb.save_game(uuid,uuid,integer,integer,jsonb),
  bbb.correct_game(uuid,uuid,integer,integer,jsonb), bbb.cancel_competition(uuid,uuid,integer),
  bbb.reassign_scorekeeper(uuid,uuid,integer,uuid), bbb.finalize_competition(uuid,uuid,integer),
  bbb.list_resumable_competitions(uuid), bbb.load_competition(uuid,uuid), bbb.history_snapshot()
to service_role;
-- Abort if unexpected shared defaults left another grantee on any new routine
-- or table. Never change another role or a project-wide default to compensate.
do $$
begin
  if exists (
    select from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.pronamespace='bbb'::regnamespace
      and a.grantee not in (p.proowner,'service_role'::regrole::oid)
  ) or exists (
    select from pg_class c, lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
    where c.oid in ('bbb.competition_nights'::regclass,'bbb.competition_participants'::regclass,
                    'bbb.competition_draft_scores'::regclass) and a.grantee<>c.relowner
  ) then raise exception 'Review unexpected BBB privileges'; end if;
end $$;
commit;
