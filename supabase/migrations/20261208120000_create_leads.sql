-- Leads & Deals
create table if not exists public.leads (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.leads enable row level security;

drop policy if exists "allow_all_leads" on public.leads;
create policy "allow_all_leads"
  on public.leads
  for all
  using (true)
  with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.leads to anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.leads;
  exception when duplicate_object then
    null;
  end;
end $$;
