-- GenLab Management — Supabase Schema
-- Run this once in Supabase Dashboard → SQL Editor → Run.
-- Firebase is used strictly for Authentication; all application data is stored here.

-- 1. Signed-in user profiles
create table if not exists public.users (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Employees
create table if not exists public.employees (
  id text primary key,
  code text,
  email text,
  device_person_id text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists employees_email_idx on public.employees (email);
create index if not exists employees_device_person_id_idx on public.employees (device_person_id);
-- One employee per device Person ID (stops duplicate imports from several tabs or devices)
create unique index if not exists employees_device_person_id_unique
  on public.employees (lower(device_person_id))
  where device_person_id is not null and device_person_id <> '';

-- 3. Attendance (one row per employee per day: id = '{date}_{employeeId}')
create table if not exists public.attendance (
  id text primary key,
  date text not null,
  employee_id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists attendance_date_idx on public.attendance (date);
create index if not exists attendance_employee_id_idx on public.attendance (employee_id);

-- 5. Projects
create table if not exists public.projects (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Clients
create table if not exists public.clients (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6b. Organizations
create table if not exists public.organizations (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6c. Activity logs (7-day rolling retention)
create table if not exists public.activity_logs (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists activity_logs_created_at_idx on public.activity_logs (created_at);

create or replace function public.prune_old_activity_logs()
returns trigger
language plpgsql
as $$
begin
  delete from public.activity_logs
  where created_at < now() - interval '7 days';
  return null;
end;
$$;

drop trigger if exists trg_prune_old_activity_logs on public.activity_logs;
create trigger trg_prune_old_activity_logs
  after insert on public.activity_logs
  for each statement
  execute function public.prune_old_activity_logs();

-- 7. Services / Product Catalog Items
create table if not exists public.catalog_items (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7b. Leads
create table if not exists public.leads (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7c. Deals
create table if not exists public.deals (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7d. Legacy claims only. Run migrations/20261218090000_manual_finance.sql after this schema.
create table if not exists public.reimbursements (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Personal Tasks (scoped per Firebase Auth uid)
create table if not exists public.tasks (
  id text primary key,
  owner_uid text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_owner_uid_idx on public.tasks (owner_uid);

-- 8. Leave requests
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  employee_id uuid,
  leave_type text,
  leave_period text,
  leave_date date,
  end_date date,
  reason text,
  status text
);
alter table public.leave_requests add column if not exists end_date date;

-- Row Level Security: allow app access via publishable key (Firebase Auth gates the app UI)
alter table public.users enable row level security;
alter table public.employees enable row level security;
alter table public.attendance enable row level security;
alter table public.projects enable row level security;
alter table public.clients enable row level security;
alter table public.organizations enable row level security;
alter table public.activity_logs enable row level security;
alter table public.catalog_items enable row level security;
alter table public.leads enable row level security;
alter table public.deals enable row level security;
alter table public.reimbursements enable row level security;
alter table public.tasks enable row level security;
alter table public.leave_requests enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['employees','attendance','projects','clients','organizations','activity_logs','catalog_items','leads','deals','tasks']
  loop
    execute format('drop policy if exists "allow_all_%s" on public.%I', tbl, tbl);
    execute format('create policy "allow_all_%s" on public.%I for all using (true) with check (true)', tbl, tbl);
  end loop;
end $$;

-- Profile and role changes go through the Firebase-verified Users API.
drop policy if exists allow_all_users on public.users;
drop policy if exists read_users on public.users;
create policy read_users on public.users for select to anon, authenticated using (true);
revoke all on public.users from public, anon, authenticated;
grant select on public.users to anon, authenticated;

drop policy if exists "allow_all_leave_requests" on public.leave_requests;
drop policy if exists "allow_insert_leave_requests" on public.leave_requests;
create policy "allow_insert_leave_requests"
  on public.leave_requests for insert to anon, authenticated
  with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table
  public.employees,
  public.attendance,
  public.projects,
  public.clients,
  public.organizations,
  public.activity_logs,
  public.catalog_items,
  public.leads,
  public.deals,
  public.tasks
to anon, authenticated;

-- Enable Supabase Realtime for live UI updates across tabs and devices
do $$
declare
  tbl text;
begin
  foreach tbl in array array['users','employees','attendance','projects','clients','organizations','activity_logs','catalog_items','leads','deals','tasks']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

-- Public Storage bucket for employee avatars (uploads go through the Firebase-verified /api/employee-photo endpoint)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'employee-photos',
  'employee-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Firebase Cloud Messaging (FCM) Web Push tokens (managed strictly via /api/push with service_role)
create table if not exists public.push_tokens (
  token text primary key,
  user_id text not null,
  email text not null,
  role text not null default 'employee',
  employee_id text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_role_idx on public.push_tokens (role);
create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from public, anon, authenticated;
grant select, insert, update, delete on public.push_tokens to service_role;
