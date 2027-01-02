-- Owner read-only checks after 005. All rows should pass.
with roles as (select unnest(array['anon','authenticated','service_role']) as r)
select r, c.relrowsecurity and not exists (
  select from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
  where has_table_privilege(r,c.oid,p)
) and has_function_privilege(r,'bbb.roster_aliases(uuid,uuid)','EXECUTE')=(r='service_role')
  and has_function_privilege(r,'bbb.confirm_scoreboard_alias(uuid,uuid,text,text)','EXECUTE')=(r='service_role')
  as pass
from roles, pg_class c where c.oid='bbb.scoreboard_aliases'::regclass;
