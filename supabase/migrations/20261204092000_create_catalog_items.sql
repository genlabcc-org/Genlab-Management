-- Services / Product Catalog Items
create table if not exists public.catalog_items (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.catalog_items enable row level security;

drop policy if exists "allow_all_catalog_items" on public.catalog_items;
create policy "allow_all_catalog_items"
  on public.catalog_items
  for all
  using (true)
  with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.catalog_items to anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.catalog_items;
  exception when duplicate_object then
    null;
  end;
end $$;
