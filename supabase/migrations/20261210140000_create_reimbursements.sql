-- Reimbursements
create table if not exists public.reimbursements (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.reimbursements enable row level security;

drop policy if exists "allow_all_reimbursements" on public.reimbursements;
create policy "allow_all_reimbursements"
  on public.reimbursements
  for all
  using (true)
  with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.reimbursements to anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.reimbursements;
  exception when duplicate_object then
    null;
  end;
end $$;
