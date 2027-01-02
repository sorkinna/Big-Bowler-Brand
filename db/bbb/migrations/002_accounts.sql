-- Owner review only. Apply once after 001. No automatic memberships.
begin;

create table bbb.accounts (
  -- No FK into shared Auth. A BBB mapping must never block shared user changes.
  user_id uuid primary key,
  role text not null default 'member' check (role in ('member', 'administrator')),
  player_id text unique references bbb.players(id),
  created_at timestamptz not null default now()
);

alter table bbb.accounts enable row level security;
revoke all on table bbb.accounts from public, anon, authenticated, service_role;
grant select on table bbb.accounts to service_role;

commit;
