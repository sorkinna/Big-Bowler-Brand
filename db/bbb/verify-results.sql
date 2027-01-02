-- Read only. Expect three passing roles and no integrity issues.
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
where c.oid='bbb.competition_game_absences'::regclass;

with published as (
  select n.id,n.state,g.game_number,g.player_id,g.origin
  from bbb.game_scores g left join bbb.competition_nights n on n.published_session_id=g.session_id
  where n.id is not null or g.origin='competition'
), entries as (
  select id,game_number,player_id,true as played from published
  union all select night_id,game_number,player_id,false from bbb.competition_game_absences
), games as (
  select id,game_number,count(distinct player_id) as players,bool_or(played) as scored
  from entries group by id,game_number
)
select id,'invalid publication origin or session' as issue from published
where origin is distinct from 'competition' or state is distinct from 'finalized'
union
select a.night_id,'absence outside finalized night' from bbb.competition_game_absences a
left join bbb.competition_nights n on n.id=a.night_id where n.state is distinct from 'finalized'
union
select e.id,'nonparticipant' from entries e where not exists (
  select from bbb.competition_participants p where p.night_id=e.id and p.player_id=e.player_id)
union
select id,'duplicate score or absence' from entries group by id,game_number,player_id,played having count(*)>1
union
select id,'score and absence' from entries group by id,game_number,player_id having bool_and(played)<>bool_or(played)
union
select g.id,'incomplete game' from games g where not g.scored or g.players<>(
  select count(*) from bbb.competition_participants p where p.night_id=g.id)
union
select n.id,'missing or noncontiguous games' from bbb.competition_nights n
left join games g on g.id=n.id where n.state='finalized'
group by n.id having min(g.game_number) is distinct from 1 or count(*)<>max(g.game_number)
  or count(*)<>jsonb_array_length(n.last_command->2->'games')
union
select n.id,'remaining draft' from bbb.competition_nights n
join bbb.competition_draft_scores d on d.night_id=n.id where n.state='finalized';
