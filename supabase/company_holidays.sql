-- Apply once to existing installations after the Firebase access rules are in place.
begin;

-- One shared day off per date. Attendance records are never rewritten.
create table if not exists public.company_holidays (
  id uuid primary key default gen_random_uuid(),
  date date not null unique check (date between date '1950-01-01' and date '9999-12-31'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text not null check (type in ('public', 'company', 'optional'))
);
alter table public.company_holidays enable row level security;
revoke all on public.company_holidays from public, anon, authenticated;
grant select, delete, insert (date, name, type), update (date, name, type)
  on public.company_holidays to anon, authenticated;

drop policy if exists holiday_read on public.company_holidays;
create policy holiday_read on public.company_holidays for select to anon, authenticated
  using ((select private.is_member()));

-- A missing or null permissions list means full access for an active admin.
-- For an ALL policy, PostgreSQL also uses USING as the write check.
drop policy if exists holiday_manage on public.company_holidays;
create policy holiday_manage on public.company_holidays for all to anon, authenticated
  using ((select private.is_admin()) and exists (
    select 1 from public.users u
    where u.id = (select private.uid()) and (
      u.data->>'permissions' is null or
      (jsonb_typeof(u.data->'permissions') = 'array' and u.data->'permissions' ? 'people-leaves')
    )
  ));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'company_holidays') then
    alter publication supabase_realtime add table public.company_holidays;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
