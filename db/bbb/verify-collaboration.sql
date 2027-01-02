-- Read-only after 004. Expect 27 table rows and 54 function rows (18 routines × 3 roles), all passing.
with access as (
  select c.relname, r.rolname,
    c.relrowsecurity as rls,
    has_schema_privilege(r.oid,c.relnamespace,'USAGE') as usage,
    has_schema_privilege(r.oid,c.relnamespace,'CREATE') as can_create,
    has_table_privilege(r.oid,c.oid,'SELECT') as can_read,
    has_any_column_privilege(r.oid,c.oid,'SELECT') as column_read,
    has_table_privilege(r.oid,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
    has_any_column_privilege(r.oid,c.oid,'INSERT,UPDATE,REFERENCES') as can_write,
    r.rolname='service_role' and c.relname in
      ('accounts','players','seasons','bowling_sessions','game_scores') as expected_read
  from pg_catalog.pg_class c cross join pg_catalog.pg_roles r
  where c.relnamespace='bbb'::regnamespace and c.relkind='r'
    and r.rolname in ('anon','authenticated','service_role')
)
select *, rls and not can_create and not can_write and usage=(rolname='service_role')
  and can_read=expected_read and column_read=expected_read as pass from access order by relname,rolname;

select p.oid::regprocedure as routine, pg_catalog.pg_get_userbyid(p.proowner) as owner,
  r.rolname, p.prosecdef, p.proconfig,
  count(*) over ()=54
    and count(*) filter (where p.oid in ('bbb.list_resumable_competitions(uuid)'::regprocedure,
                                         'bbb.load_competition(uuid,uuid)'::regprocedure)) over ()=6
    and p.proowner=n.nspowner and p.proconfig @> array['search_path=""']
    and (p.proname not in ('list_resumable_competitions','load_competition') or p.provolatile='s')
    and p.prosecdef=(left(p.proname,1)<>'_' and p.proname<>'history_snapshot')
    and has_function_privilege(r.oid,p.oid,'EXECUTE') =
      (r.rolname='service_role' and left(p.proname,1)<>'_' and p.proname not in ('create_competition','reassign_scorekeeper'))
    and not exists (select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
                    where a.grantee not in (p.proowner,'service_role'::regrole::oid)) as pass
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
cross join pg_catalog.pg_roles r
where n.nspname='bbb' and r.rolname in ('anon','authenticated','service_role')
order by routine,rolname;

-- Immediately after migration: 18, 5, 34, 721, 98781, 3, 721.
select count(distinct g.player_id) players, count(distinct s.season_id) seasons,
  count(distinct g.session_id) sessions, count(*) games, sum(g.score) pins,
  count(*) filter(where g.game_number is null) unknown_games, count(distinct (g.worksheet,g.cell)) sources
from bbb.game_scores g join bbb.bowling_sessions s on s.id=g.session_id where g.origin='workbook';

-- No rows expected. Check retained raw scores, publication linkage and draft cleanup.
select n.id from bbb.competition_nights n
where n.state='finalized' and (
  exists(select from bbb.competition_draft_scores d where d.night_id=n.id)
  or not exists(select from bbb.bowling_sessions s where s.id=n.published_session_id
    and s.season_id=n.season_id and s.session_date=n.club_date)
  or (select count(*)=0 or count(*) <> max(g.game_number) *
      (select count(*) from bbb.competition_participants p where p.night_id=n.id)
    from bbb.game_scores g where g.session_id=n.published_session_id and g.origin='competition')
)
union
select n.id from bbb.game_scores g left join bbb.competition_nights n on n.published_session_id=g.session_id
where g.origin='competition' and not exists(select from bbb.competition_participants p
  where p.night_id=n.id and p.player_id=g.player_id);

-- Expect no rows. Legacy nights may have no activity before migration.
select n.id from bbb.competition_nights n join bbb.competition_activity a on a.night_id=n.id
group by n.id having max(a.revision)<>n.revision or count(*)<>max(a.revision)-min(a.revision)+1;
