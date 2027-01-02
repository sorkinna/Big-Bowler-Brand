-- Run once as the BBB schema owner after 004.
begin;
set local search_path = '';
do $$ begin
  if current_user in ('anon','authenticated','service_role') or
     (select nspowner from pg_namespace where nspname='bbb') is distinct from current_user::regrole::oid
  then raise exception 'Review BBB ownership'; end if;
end $$;

create table bbb.scoreboard_aliases (
  alias_key text primary key check (length(alias_key) between 1 and 80 and alias_key ~ '^[a-z0-9]+$'),
  player_id text not null references bbb.players(id),
  confirmed_by uuid not null,
  confirmed_at timestamptz not null default now()
);
alter table bbb.scoreboard_aliases enable row level security;
revoke all on bbb.scoreboard_aliases from public, anon, authenticated, service_role;

create function bbb.roster_aliases(actor uuid, night uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform bbb._require_account(actor,false);
  return (select coalesce(jsonb_object_agg(a.alias_key,a.player_id),'{}'::jsonb)
    from bbb.scoreboard_aliases a join bbb.competition_participants p using(player_id)
    join bbb.competition_nights n on n.id=p.night_id
    where n.id=night and n.state='in_progress');
end $$;

create function bbb.confirm_scoreboard_alias(actor uuid, night uuid, label text, player text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform bbb._require_account(actor,false);
  perform 1 from bbb.competition_nights n join bbb.competition_participants p on n.id=p.night_id
    where n.id=night and n.state='in_progress' and p.player_id=player for share of n;
  if not found then raise exception 'Invalid roster'; end if;
  insert into bbb.scoreboard_aliases(alias_key,player_id,confirmed_by)
    values(label,player,actor) on conflict do nothing;
  return exists(select from bbb.scoreboard_aliases where alias_key=label and player_id=player);
end $$;
revoke all on function bbb.roster_aliases(uuid,uuid), bbb.confirm_scoreboard_alias(uuid,uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function bbb.roster_aliases(uuid,uuid), bbb.confirm_scoreboard_alias(uuid,uuid,text,text)
  to service_role;
commit;
