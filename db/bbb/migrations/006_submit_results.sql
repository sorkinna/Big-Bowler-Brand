-- Owner review after 005. One transaction for this migration, no data backfill.
begin;
set local search_path = '';
set local lock_timeout = '5s';
do $$ begin
  if current_user in ('anon','authenticated','service_role') or
     (select nspowner from pg_namespace where nspname='bbb') is distinct from current_user::regrole::oid
     or exists(select from pg_proc where pronamespace='bbb'::regnamespace and proowner<>current_user::regrole::oid)
  then raise exception 'Review BBB ownership'; end if;
end $$;

create table bbb.competition_game_absences (
  night_id uuid,
  game_number smallint check(game_number>0),
  player_id text,
  confirmed_by uuid not null,
  confirmed_at timestamptz not null default clock_timestamp(),
  primary key(night_id,game_number,player_id),
  foreign key(night_id,player_id) references bbb.competition_participants(night_id,player_id)
);
alter table bbb.competition_game_absences enable row level security;
revoke all on bbb.competition_game_absences from public, anon, authenticated, service_role;

-- Array order defines contiguous game numbers. Only explicit didNotBowl:true
-- represents absence. _advance locks the night, verifies membership/state,
-- audits the revision and recognizes the identical actor + payload on retry.
create function bbb.submit_results(actor uuid, night uuid, expected integer, games jsonb, confirmed_draft_games integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  n bbb.competition_nights;
  participants integer;
  draft_count integer;
  g jsonb;
  num integer := 0;
  sid text;
  written integer;
  scored integer := 0;
begin
  if bbb._advance(actor,night,expected,'finalize',
      jsonb_build_object('games',games,'confirmed_draft_games',confirmed_draft_games)) then
    select * into strict n from bbb.competition_nights where id=night;
    if n.state<>'in_progress' or jsonb_typeof(games) is distinct from 'array'
       or jsonb_array_length(games) not between 1 and 32767
      then raise exception 'Incomplete night'; end if;
    -- The locked revision binds confirmation to the draft the member reviewed.
    -- Check only on first execution, since a successful retry has no drafts.
    select coalesce(max(game_number),0) into draft_count
      from bbb.competition_draft_scores where night_id=night;
    if draft_count>jsonb_array_length(games) then
      if confirmed_draft_games is distinct from draft_count then raise exception 'Stale revision'; end if;
    elsif confirmed_draft_games is not null then
      raise exception 'Stale revision';
    end if;
    select count(*) into participants from bbb.competition_participants where night_id=night;
    delete from bbb.competition_draft_scores where night_id=night;
    for g in select value from jsonb_array_elements(games) loop
      num:=num+1;
      if jsonb_typeof(g) is distinct from 'array' or jsonb_array_length(g)<>participants
         or (select count(distinct e->>'playerId') from jsonb_array_elements(g) e)<>participants
         or exists(select from jsonb_array_elements(g) e where
           jsonb_typeof(e->'playerId') is distinct from 'string' or not (
             e=jsonb_build_object('playerId',e->>'playerId','didNotBowl',true)
             or (e=jsonb_build_object('playerId',e->>'playerId','score',e->'score')
               and jsonb_typeof(e->'score')='number' and e->>'score' ~ '^[0-9]{1,3}$')))
        then raise exception 'Invalid game entries'; end if;
      -- Both FKs require actual roster membership. Distinct IDs plus exact
      -- cardinality and exclusive shapes guarantee one entry per participant.
      insert into bbb.competition_draft_scores(night_id,game_number,player_id,score)
        select night,num,e->>'playerId',(e->>'score')::smallint
        from jsonb_array_elements(g) e where e ? 'score';
      get diagnostics written=row_count;
      if written=0 then raise exception 'Empty game'; end if;
      scored:=scored+written;
      insert into bbb.competition_game_absences(night_id,game_number,player_id,confirmed_by)
        select night,num,e->>'playerId',actor from jsonb_array_elements(g) e where e ? 'didNotBowl';
    end loop;
    sid:='s'||n.season_id||'-'||to_char(n.club_date,'YYYY-MM-DD');
    insert into bbb.bowling_sessions(id,season_id,session_date) values(sid,n.season_id,n.club_date);
    insert into bbb.game_scores(id,session_id,player_id,game_number,score,origin)
      select 'competition-'||night||'-'||game_number||'-'||player_id,
             sid,player_id,game_number,score,'competition'
      from bbb.competition_draft_scores where night_id=night;
    get diagnostics written=row_count;
    if written<>scored or scored+(select count(*) from bbb.competition_game_absences where night_id=night)
        <>num::bigint*participants then raise exception 'Publication count mismatch'; end if;
    update bbb.competition_nights set state='finalized', published_session_id=sid, finalized_at=clock_timestamp()
      where id=night;
    delete from bbb.competition_draft_scores where night_id=night;
  else
    select published_session_id into strict sid from bbb.competition_nights where id=night and state='finalized';
  end if;
  return (select jsonb_build_object('players',count(distinct player_id),'games',count(distinct game_number),'scores',count(*))
          from bbb.game_scores where session_id=sid and origin='competition');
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
        'gameNumber',g.game_number,'scores',g.scores,
        'absent', (select coalesce(jsonb_agg(x.player_id order by x.player_id),'[]')
                   from bbb.competition_game_absences x where x.night_id=n.id and x.game_number=g.game_number)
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

revoke all on function bbb.finalize_competition(uuid,uuid,integer),
  bbb.submit_results(uuid,uuid,integer,jsonb,integer), bbb.load_competition(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function bbb.submit_results(uuid,uuid,integer,jsonb,integer), bbb.load_competition(uuid,uuid) to service_role;
-- Fail closed on unexpected default grants or inherited application privileges.
do $$ begin
  if not (select bool_and(pass) from (
with routines as (
  select p.*, p.proname<>'finalize_competition' as callable
  from pg_proc p where p.oid in (
    'bbb.submit_results(uuid,uuid,integer,jsonb,integer)'::regprocedure,
    'bbb.load_competition(uuid,uuid)'::regprocedure,
    'bbb.finalize_competition(uuid,uuid,integer)'::regprocedure)
), roles as (select unnest(array['anon','authenticated','service_role']) r)
select r, c.relrowsecurity and c.relowner=ns.nspowner
  and not exists (
    select from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where a.grantee<>c.relowner
  ) and not exists (
    select from pg_attribute col, lateral aclexplode(col.attacl) a
    where col.attrelid=c.oid and a.grantee<>c.relowner
  ) and not has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  and not exists (
    select from routines f where f.proowner<>ns.nspowner or not f.prosecdef
      or not coalesce(f.proconfig @> array['search_path=""'],false)
      or has_function_privilege(r,f.oid,'EXECUTE')<>(f.callable and r='service_role')
      or exists (
        select from aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a
        where a.grantee<>f.proowner and
          (not f.callable or a.grantee<>'service_role'::regrole::oid or a.is_grantable)
      )
  ) as pass
from roles,pg_class c join pg_namespace ns on ns.oid=c.relnamespace
where c.oid='bbb.competition_game_absences'::regclass
  ) checks) then raise exception 'Review unexpected BBB results privileges'; end if;
end $$;
commit;
