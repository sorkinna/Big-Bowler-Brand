-- Read-only. First result must contain 12 rows after 001 or 15 after 002, all passing.
-- After 003 also run verify-competition.sql for function grants and workbook-only checks.
with access_check as (
  select r.rolname, c.relname, c.relrowsecurity,
    has_schema_privilege(r.oid, n.oid, 'USAGE') as can_use,
    has_schema_privilege(r.oid, n.oid, 'CREATE') as can_create,
    has_table_privilege(r.oid, c.oid, 'SELECT') as can_read,
    has_table_privilege(r.oid, c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as can_write,
    has_any_column_privilege(r.oid, c.oid, 'INSERT,UPDATE,REFERENCES') as column_write,
    has_any_column_privilege(r.oid, c.oid, 'SELECT') as column_read
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  cross join pg_catalog.pg_roles r
  where n.nspname = 'bbb' and c.relkind = 'r'
    and r.rolname in ('anon', 'authenticated', 'service_role')
)
select *, relrowsecurity and not can_create and not can_write and not column_write
  and can_use = (rolname = 'service_role')
  and can_read = (rolname = 'service_role' and relname in ('players','seasons','bowling_sessions','game_scores','accounts'))
  and column_read = can_read as pass
from access_check order by rolname, relname;

-- Run after seeding. Compare with the local summary.
select (select count(*) from bbb.players) as players,
       (select count(*) from bbb.seasons) as seasons,
       (select count(*) from bbb.bowling_sessions) as nights,
       count(*) as games, sum(score) as pins, round(avg(score),2) as average,
       max(score) as high, count(*) filter (where game_number is null) as unknown_games
from bbb.game_scores;

select p.display_name, count(*) as games, sum(g.score) as pins,
       round(avg(g.score),2) as average, max(g.score) as high
from bbb.players p join bbb.game_scores g on g.player_id = p.id
group by p.id order by p.display_name;

select s.season_id, count(distinct s.id) as nights, count(*) as games,
       sum(g.score) as pins, round(avg(g.score),2) as average, max(g.score) as high
from bbb.bowling_sessions s join bbb.game_scores g on g.session_id = s.id
group by s.season_id order by s.season_id;
