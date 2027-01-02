-- Owner review, once after 003. No changes to shared roles or previous records.
begin;
set local search_path = '';
set local lock_timeout = '5s';
do $$
begin
  if current_user in ('anon','authenticated','service_role') or
     (select nspowner from pg_namespace where nspname='bbb') is distinct from current_user::regrole::oid
     or exists (select from pg_proc where pronamespace='bbb'::regnamespace
                and proowner<>current_user::regrole::oid) then
    raise exception 'Review BBB ownership';
  end if;
end $$;

-- Record new revisions only. Never guess who created a pre-004 night.
create table bbb.competition_activity (
  night_id uuid references bbb.competition_nights(id),
  revision integer check (revision >= 0),
  actor_id uuid not null,
  operation text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (night_id,revision)
);
alter table bbb.competition_activity enable row level security;
revoke all on table bbb.competition_activity from public, anon, authenticated, service_role;

-- Retire the old caller-selected season and keeper APIs.
revoke all on function bbb.create_competition(uuid,uuid,integer,date,uuid),
  bbb.reassign_scorekeeper(uuid,uuid,integer,uuid) from public, anon, authenticated, service_role;

create function bbb.create_club_night(actor uuid, night uuid, local_date date)
returns integer language plpgsql security definer set search_path = '' as $$
declare n bbb.competition_nights;
begin
  perform bbb._require_account(actor,false);
  -- The original keeper columns remain populated for 003 compatibility.
  insert into bbb.competition_nights(id,season_id,club_date,scorekeeper_id,initial_keeper_id)
    values(night,(select max(id) from bbb.seasons),local_date,actor,actor)
    on conflict (id) do nothing returning * into n;
  if not found then
    select * into strict n from bbb.competition_nights where id=night;
    if n.club_date is distinct from local_date or not exists (
      select from bbb.competition_activity where night_id=night and revision=0 and actor_id=actor
    ) then raise exception 'Conflicting competition'; end if;
    return n.revision;
  end if;
  if exists(select from bbb.bowling_sessions where season_id=n.season_id and session_date=local_date)
    then raise exception 'Session already exists'; end if;
  insert into bbb.competition_activity(night_id,revision,actor_id,operation) values(night,0,actor,'create');
  return 0;
end $$;

create or replace function bbb._advance(actor uuid, night uuid, expected integer, operation text, payload jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  n bbb.competition_nights;
  administrative boolean := operation in ('cancel','reassign');
  command jsonb := jsonb_build_array(actor,operation,payload);
begin
  select * into strict n from bbb.competition_nights where id=night for update;
  perform bbb._require_account(actor,administrative);
  if expected = n.revision-1 and command=n.last_command then return false; end if;
  if n.revision is distinct from expected then raise exception 'Stale revision'; end if;
  if n.state in ('cancelled','finalized') or
     (not administrative and (n.state='setup') <> (operation in ('setup','start'))) then
    raise exception 'Invalid state';
  end if;
  update bbb.competition_nights set revision=revision+1, last_command=command, updated_at=clock_timestamp()
    where id=night;
  insert into bbb.competition_activity(night_id,revision,actor_id,operation)
    values(night,expected+1,actor,operation);
  return true;
end $$;

create or replace function bbb.update_setup(actor uuid, night uuid, expected integer, roster jsonb,
  method text, mode text, take_n integer, enabled boolean, pins1 integer, pins2 integer)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if bbb._advance(actor,night,expected,'setup',jsonb_build_array(roster,method,mode,take_n,enabled,pins1,pins2)) then
    perform bbb._validate_entries(roster,'lane');
    if mode='best' and (select count(*) filter(where e->>'lane'='1')=count(*) filter(where e->>'lane'='2')
        or take_n > least(count(*) filter(where e->>'lane'='1'),count(*) filter(where e->>'lane'='2'))
        from jsonb_array_elements(roster) e) then raise exception 'Invalid best N'; end if;
    update bbb.competition_nights set assignment=method,counting=mode,best_n=take_n,
      handicap_enabled=enabled,lane1_pins=pins1,lane2_pins=pins2 where id=night;
    delete from bbb.competition_participants where night_id=night;
    insert into bbb.competition_participants(night_id,player_id,lane)
      select night,e->>'playerId',(e->>'lane')::smallint from jsonb_array_elements(roster) e;
  end if;
  return expected+1;
end $$;

create or replace function bbb.start_competition(actor uuid, night uuid, expected integer)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if bbb._advance(actor,night,expected,'start',null) then
    -- Normalize an older equal-size draft at start, never change active nights.
    if (select count(*) filter(where lane=1)=count(*) filter(where lane=2)
        from bbb.competition_participants where night_id=night) then
      update bbb.competition_nights set counting='all',best_n=null where id=night;
    end if;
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

create or replace function bbb.list_resumable_competitions(actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform 1 from bbb.accounts where user_id=actor;
  if not found then raise insufficient_privilege using message='BBB membership required'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',n.id,'season',n.season_id,'date',n.club_date,'state',n.state,
      'revision',n.revision
    ) order by n.club_date desc,n.id),'[]')
    from bbb.competition_nights n
    where n.state in ('setup','in_progress')
  );
end $$;

create or replace function bbb.load_competition(actor uuid, night uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  select jsonb_build_object(
    'id',n.id,'season',n.season_id,'date',n.club_date,'state',n.state,
    'revision',n.revision,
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
  where n.id=night;
  -- Missing and inaccessible IDs are indistinguishable.
  if not found then raise insufficient_privilege using message='Competition unavailable'; end if;
  return result;
end $$;

-- CREATE OR REPLACE retains the restricted ACLs from 003.
revoke all on function bbb.create_club_night(uuid,uuid,date) from public, anon, authenticated, service_role;
grant execute on function bbb.create_club_night(uuid,uuid,date) to service_role;
do $$
begin
  if exists (select from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where p.oid='bbb.create_club_night(uuid,uuid,date)'::regprocedure
      and a.grantee not in (p.proowner,'service_role'::regrole::oid))
    or exists (select from pg_class c, lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
      where c.oid='bbb.competition_activity'::regclass and a.grantee<>c.relowner)
    then raise exception 'Review unexpected BBB grants'; end if;
end $$;
commit;
