-- GenLab Management: the complete database schema, in one file.
--
-- New database: Supabase Dashboard > Authentication > Third-party Auth > add Firebase with
-- project id genlab-management-1e31a, then paste this whole file in the SQL Editor and Run.
-- It can be run again safely: it keeps existing data and resets the access rules to these.
--
-- Sign-in is Firebase; every browser request carries the person's Firebase token and the
-- access rules in part 5 decide what they may see or change. The server uses a private key.
begin;

-- ========================================================================================
-- 1. Tables
-- ========================================================================================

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

-- 7d. Legacy claims archive, closed to the browser. Current claims are in finance_records.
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

-- ========================================================================================
-- 2. Finance (server only)
-- ========================================================================================

create table if not exists public.finance_records (
  id text primary key,
  organization_id text not null,
  kind text not null check (kind in ('invoice','payment','expense','claim','payroll')),
  data jsonb not null,
  attachment jsonb,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz
);
create index if not exists finance_org_kind on public.finance_records(organization_id,kind);
-- April through March. Allow an archived entry to be corrected by re-entry.
create unique index if not exists finance_invoice_number on public.finance_records
  (organization_id, (lower(trim(data->>'number'))),
  ((left(data->>'date',4))::int - case when substring(data->>'date',6,2) < '04' then 1 else 0 end))
  where kind='invoice' and deleted_at is null;
create unique index if not exists finance_salary_month on public.finance_records
  (organization_id, (data->>'employeeId'), (left(data->>'date',7)))
  where kind='payroll' and deleted_at is null;

create table if not exists public.finance_history (
  sequence bigint generated always as identity primary key,
  organization_id text not null,
  record_id text not null references public.finance_records(id),
  version integer not null,
  actor text not null,
  actor_uid text not null,
  action text not null,
  snapshot jsonb not null,
  changed_at timestamptz not null default now(),
  unique(record_id,version)
);
create index if not exists finance_org_history on public.finance_history(organization_id,sequence);

alter table public.finance_records enable row level security;
alter table public.finance_history enable row level security;
revoke all on public.finance_records, public.finance_history from public, anon, authenticated, service_role;
grant select on public.finance_records, public.finance_history to service_role;

-- Server checks permissions and validates the complete allocation set before calling.
-- Reject if a concurrent transaction changed a balance during those checks.
create or replace function public.save_finance_record(
  p_org text, p_id text, p_kind text, p_version integer, p_revision bigint,
  p_data jsonb, p_file jsonb, p_archive boolean, p_uid text, p_actor text
) returns void language plpgsql security definer set search_path = '' as $$
declare saved public.finance_records;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org, 0));
  if p_revision is distinct from (select coalesce(max(sequence),0) from public.finance_history where organization_id=p_org)
    then raise exception 'Refresh and retry' using errcode='40001'; end if;
  if p_version=0 and not p_archive then
    insert into public.finance_records(id,organization_id,kind,data,attachment,created_by)
      values(p_id,p_org,p_kind,p_data,p_file,p_uid) returning * into saved;
  else
    update public.finance_records set
      data=case when p_archive then data else p_data end,
      attachment=case when p_archive then attachment when p_data->>'fileName' is null then null
        else coalesce(p_file,attachment) end,
      deleted_at=case when p_archive then now() end,
      updated_at=now(), version=version+1
      where id=p_id and organization_id=p_org and kind=p_kind and version=p_version and deleted_at is null
      returning * into saved;
    if not found then raise exception 'Refresh and retry' using errcode='40001'; end if;
  end if;
  insert into public.finance_history(organization_id,record_id,version,actor,actor_uid,action,snapshot)
    values(p_org,p_id,saved.version,p_actor,p_uid,
      case when p_archive then 'Archived' when p_version=0 then 'Created' else 'Edited' end,saved.data);
end $$;
revoke all on function public.save_finance_record from public, anon, authenticated;
grant execute on function public.save_finance_record to service_role;

-- ========================================================================================
-- 3. Accounts and roles (changed only through /api/users)
-- ========================================================================================

create unique index if not exists users_account_email
  on public.users (lower(trim(data->>'email'))) where trim(data->>'email') <> '';

-- An employee may belong to only one signed-in account, even after an
-- untrusted directory email edit.
create unique index if not exists users_employee_link
  on public.users ((data->>'employeeId')) where data->>'employeeId' is not null;

create or replace view public.finance_access with (security_invoker = true) as
select u.id as uid, o.id as organization_id,
  case when e.data->>'organizationId' = o.id then e.id end as employee_id,
  case when u.data->>'role' is distinct from 'admin' or e.data->>'status' = 'Inactive' then array[]::text[]
       when coalesce(jsonb_typeof(u.data->'permissions'),'null') = 'null' then
         array['finance-invoicing','finance-payments','finance-expenses',
               'finance-reimbursements','finance-payroll','finance-reports']
       when jsonb_typeof(u.data->'permissions') = 'array' then
         array(select p from jsonb_array_elements_text(u.data->'permissions') p where p like 'finance-%')
       else array[]::text[] end as permissions,
  lower(trim(u.data->>'email')) as email, o.data->>'name' as organization_name
from public.users u
left join public.employees e on e.id = u.data->>'employeeId'
  and lower(trim(e.email)) = lower(trim(u.data->>'email'))
join public.organizations o on (u.data->>'role' = 'admin' and e.data->>'status' is distinct from 'Inactive')
  or o.id = e.data->>'organizationId'
where u.id not like 'admin:%' and trim(u.data->>'email') <> ''
  and (u.data->>'employeeId' is null or e.id is not null);
revoke all on public.finance_access from public, anon, authenticated;
grant select on public.finance_access to service_role;

-- p_uid and p_email come from Firebase accounts:lookup, never the request body.
create or replace function public.user_access(p_uid text, p_email text, p_action text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.users;
  target public.users;
  emp public.employees;
  email_key text := lower(trim(p_email));
  target_email text := lower(trim(p_input->>'email'));
  pages jsonb;
  stamp bigint := floor(extract(epoch from now()) * 1000);
  is_inactive boolean := false;
begin
  if nullif(email_key,'') is null or nullif(p_uid,'') is null or p_uid like 'admin:%'
    then raise exception 'Invalid identity' using errcode='42501'; end if;
  -- Serialize profile activation with role edits so a stale login cannot
  -- undo a concurrent revocation or duplicate an invited account.
  perform pg_advisory_xact_lock(hashtextextended('genlab.user_access',0));
  select * into actor from public.users where id=p_uid;
  if actor.id is not null and lower(trim(actor.data->>'email')) is distinct from email_key
    then raise exception 'Identity mismatch' using errcode='42501'; end if;

  if p_action='login' then
    if actor.id is null then
      select * into actor from public.users where id='admin:' || email_key;
      if actor.id is not null then
        if p_input->>'verified' is distinct from 'true' then
          raise exception 'Verify your email before accepting an admin invitation.' using errcode='P0001';
        end if;
        delete from public.users where id=actor.id;
      else
        actor.data := jsonb_build_object('role','employee','email',email_key);
      end if;
    end if;
    select * into emp from public.employees where lower(trim(email))=email_key
      and (actor.data->>'employeeId' is null or id=actor.data->>'employeeId');
    is_inactive := (emp.data->>'status' = 'Inactive');
    if emp.id is null and (actor.data->>'employeeId' is not null or actor.data->>'role' is distinct from 'admin')
      then raise exception 'No active account for this email.' using errcode='P0001'; end if;
    if p_input->>'portal'='admin' and (actor.data->>'role' is distinct from 'admin' or is_inactive)
      then raise exception 'You do not have admin access. Please use Employee login.' using errcode='P0001'; end if;
    if p_input->>'portal'='employee' and emp.id is null
      then raise exception 'Employee login requires a registered work email.' using errcode='P0001'; end if;
    insert into public.users(id,data) values(p_uid, actor.data || jsonb_build_object(
      'email',email_key,'employeeId',emp.id,'lastLoginAt',stamp,
      'name',coalesce(nullif(p_input->>'name',''),actor.data->>'name',emp.data->>'name',split_part(email_key,'@',1)),
      'photoURL',coalesce(p_input->>'photoURL',actor.data->>'photoURL'),'provider',p_input->>'provider'))
    on conflict(id) do update set data=excluded.data, updated_at=now();
    return jsonb_build_object('allowed',true,'portal',p_input->>'portal',
      'permissions', case when is_inactive then null else actor.data->'permissions' end,
      'canAccessAdmin', (actor.data->>'role'='admin' and not is_inactive),
      'canAccessEmployee', emp.id is not null);
  end if;

  pages := actor.data->'permissions';
  if actor.data->>'role' is distinct from 'admin' or
    (coalesce(jsonb_typeof(pages),'null') <> 'null' and
      (jsonb_typeof(pages)<>'array' or not (pages ? 'admin-users-role'))) or
    (actor.data->>'employeeId' is not null and not exists (
      select 1 from public.employees where id=actor.data->>'employeeId'
        and lower(trim(email))=email_key and data->>'status' is distinct from 'Inactive'))
    then raise exception 'Users & Role access required' using errcode='42501'; end if;

  if p_action='invite' then
    if exists(select 1 from public.employees where lower(trim(email))=target_email)
      then raise exception 'Change this employee’s role in Users & Role.' using errcode='P0001'; end if;
    insert into public.users(id,data) values('admin:' || target_email, jsonb_build_object(
      'role','admin','email',target_email,'name',p_input->>'name','provider','invited','createdAt',stamp));
    return '{"ok":true}';
  end if;

  if p_action='role' and p_input->>'id' is null then
    select * into emp from public.employees where id=p_input->>'employeeId'
      and lower(trim(email))=target_email and trim(email)<>'';
    if emp.id is null then raise exception 'Check the employee work email and refresh.' using errcode='P0001'; end if;
    insert into public.users(id,data) values('admin:' || target_email, jsonb_build_object(
      'employeeId',emp.id,'role','employee','email',target_email,'name',emp.data->>'name')) returning * into target;
  else
    select * into target from public.users where id=p_input->>'id';
  end if;
  if target.id is null then raise exception 'Account changed. Refresh and retry.' using errcode='P0001'; end if;
  if target.id=p_uid and p_action<>'permissions' then raise exception 'Cannot remove own role' using errcode='42501'; end if;
  if p_action='role' and p_input->>'role' in ('employee','admin') then
    update public.users set data=data || jsonb_build_object('role',p_input->>'role'),updated_at=now() where id=target.id;
  elsif p_action='permissions' and target.data->>'role'='admin' and jsonb_typeof(p_input->'permissions')='array' then
    update public.users set data=data || jsonb_build_object('permissions',p_input->'permissions',
      'permissionsVersion',p_input->'permissionsVersion'),updated_at=now() where id=target.id;
  elsif p_action='delete' and target.data->>'employeeId' is null then
    delete from public.users where id=target.id;
  else
    raise exception 'Invalid role change. Refresh and retry.' using errcode='P0001';
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.user_access from public, anon, authenticated;
grant execute on function public.user_access to service_role;

-- The server calls this only for a verified Google sign-in. A legacy Gmail
-- profile can have a Firebase UID from before the current sign-in setup.
-- Reuse that account atomically instead of inserting a duplicate email.
create or replace function public.google_profile_login(p_uid text, p_email text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  email_key text := lower(trim(p_email));
  profile public.users;
  result jsonb;
begin
  if p_input->>'verified' is distinct from 'true'
     or p_input->>'provider' is distinct from 'google.com'
     or email_key is null or email_key !~ '^[^@[:space:]]+@gmail[.]com$'
     or nullif(p_uid,'') is null or p_uid like 'admin:%' then
    raise exception 'Invalid Google identity' using errcode='42501';
  end if;

  -- Use the same lock as user_access for invites, role edits and concurrent logins.
  perform pg_advisory_xact_lock(hashtextextended('genlab.user_access',0));
  select * into profile from public.users where lower(trim(data->>'email'))=email_key;
  if profile.id is not null and profile.id <> p_uid and profile.id <> 'admin:' || email_key then
    if profile.data->>'provider' is distinct from 'google.com'
       or profile.data->>'firebaseUidConfirmed' = 'true'
       or exists (select 1 from public.users where id=p_uid) then
      raise exception 'This Google sign-in is already linked to another profile. Contact your administrator.'
        using errcode='P0001';
    end if;
    update public.users set id=p_uid where id=profile.id;
    -- Personal task subscriptions use the Firebase UID as the owner key.
    update public.tasks set owner_uid=p_uid where owner_uid=profile.id;
  end if;

  -- Recheck the current role, portal, active status and work email. Exceptions
  -- roll back the entire change. The browser supplies no role or permissions.
  result := public.user_access(p_uid, email_key, 'login', p_input);
  update public.users set data=data || '{"firebaseUidConfirmed":true}'::jsonb
    where id=p_uid and data->>'firebaseUidConfirmed' is distinct from 'true';
  return result;
end $$;
revoke all on function public.google_profile_login from public, anon, authenticated;
grant execute on function public.google_profile_login to service_role;

-- ========================================================================================
-- 4. What the server's private key may use
-- ========================================================================================

grant select on public.users, public.employees, public.organizations, public.clients, public.catalog_items to service_role;
grant update on public.users to service_role;
grant select, insert, update, delete on public.attendance, public.leave_requests to service_role;
grant usage on schema public to anon, authenticated, service_role;

alter table public.reimbursements enable row level security;
drop policy if exists allow_all_reimbursements on public.reimbursements;
revoke all on public.reimbursements from public, anon, authenticated;

-- ========================================================================================
-- 5. Access rules: who may see and change what
-- ========================================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Firebase account id of the caller. Only tokens from this app's Firebase project count.
create or replace function private.uid() returns text
language sql stable set search_path = '' as $$
  select case
    when auth.jwt()->>'iss' = 'https://securetoken.google.com/genlab-management-1e31a'
     and auth.jwt()->>'aud' = 'genlab-management-1e31a'
    then nullif(auth.jwt()->>'sub', '')
  end
$$;

create or replace function private.email() returns text
language sql stable set search_path = '' as $$
  select case when private.uid() is not null
    then nullif(lower(trim(auth.jwt()->>'email')), '') end
$$;

-- The caller's employee record. Having a Firebase account is not enough: the account must
-- have logged in to the app and still match an employee's work email.
create or replace function private.employee_id() returns text
language sql stable security definer set search_path = '' as $$
  select e.id::text
  from public.users u
  join public.employees e on e.id::text = u.data->>'employeeId'
  where u.id = private.uid()
    and lower(trim(u.data->>'email')) = private.email()
    and lower(trim(e.email)) = private.email()
$$;

-- Same rule as user_access: an admin linked to an employee must still be active.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users u
    where u.id = private.uid()
      and lower(trim(u.data->>'email')) = private.email()
      and u.data->>'role' = 'admin'
      and (
        nullif(u.data->>'employeeId', '') is null
        or exists (
          select 1 from public.employees e
          where e.id::text = u.data->>'employeeId'
            and lower(trim(e.email)) = private.email()
            and e.data->>'status' is distinct from 'Inactive'
        )
      )
  )
$$;

create or replace function private.is_member() returns boolean
language sql stable set search_path = '' as $$
  select private.is_admin() or private.employee_id() is not null
$$;

-- The tasks table also stores roles and announcements.
create or replace function private.task_kind(p_id text, p_owner text, p_data jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_owner = '__role__' or p_id like 'role\_%' or p_id like 'urole\_%'
      or p_data->>'kind' in ('role', 'user-role') or p_data->>'ownerUid' = '__role__' then 'role'
    when p_owner = '__announcement__' or p_id like 'ann\_%'
      or p_data->>'kind' = 'announcement' or p_data->>'ownerUid' = '__announcement__' then 'announcement'
    else 'task'
  end
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- Employees need colleagues' names and photos for tasks and projects, but not their salary,
-- date of birth, phone or other private details, so they read this list instead of the table.
create or replace view public.employee_directory
with (security_barrier = true, security_invoker = false) as
select
  e.id,
  e.code,
  e.email,
  case when mine.ok then e.device_person_id end as device_person_id,
  case when mine.ok then e.data
    -- Only the fields listed here are shared. New employee fields stay private by default.
    else (
      select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb)
      from jsonb_each(e.data) f
      where f.key in ('name', 'code', 'email', 'photoURL', 'role', 'department', 'status',
        'organization', 'organizationId', 'company')
    )
  end as data,
  e.created_at,
  e.updated_at
from public.employees e
cross join lateral (
  select e.id::text = (select private.employee_id()) or (select private.is_admin()) as ok
) mine
where (select private.is_member());

-- Read only: a view like this would otherwise be a way around the table's rules.
revoke all on public.employee_directory from public, anon, authenticated, service_role;
grant select on public.employee_directory to anon, authenticated;

do $$
declare
  tables text[] := array['users','employees','attendance','leave_requests','projects','clients',
    'organizations','activity_logs','catalog_items','leads','deals','tasks'];
  admin_write text[] := array['clients','organizations'];
  t text;
  p record;
begin
  foreach t in array tables loop
    continue when to_regclass('public.' || t) is null;
    for p in select policyname from pg_catalog.pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    if t <> 'users' then
      execute format('grant insert, update, delete on public.%I to anon, authenticated', t);
      execute format('create policy admin_all on public.%I for all to anon, authenticated
        using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    end if;
    if t = any(admin_write) then
      execute format('create policy member_read on public.%I for select to anon, authenticated
        using ((select private.is_member()))', t);
    end if;
  end loop;
end $$;

-- Accounts: your own, or all of them for admins. Changes go through /api/users.
create policy read_own_or_admin on public.users for select to anon, authenticated
  using (id = (select private.uid()) or (select private.is_admin()));

-- Employees: your own full record, or all of them for admins. Colleagues' names and photos come
-- from the employee_directory view, which leaves out salary and personal details.
create policy read_own on public.employees for select to anon, authenticated
  using (id::text = (select private.employee_id()));

-- Attendance: employees read their own days and log their own movements. Scans and manual
-- check-ins are saved by the server, so nobody can edit their own check-in or check-out.
create policy employee_read_own on public.attendance for select to anon, authenticated
  using (employee_id in ((select private.employee_id()), 'mov:' || (select private.employee_id())));
create policy employee_add_movement on public.attendance for insert to anon, authenticated
  with check (id like 'mov\_%' and employee_id = 'mov:' || (select private.employee_id()));
create policy employee_change_movement on public.attendance for update to anon, authenticated
  using (id like 'mov\_%' and employee_id = 'mov:' || (select private.employee_id()))
  with check (id like 'mov\_%' and employee_id = 'mov:' || (select private.employee_id()));
create policy employee_delete_movement on public.attendance for delete to anon, authenticated
  using (id like 'mov\_%' and employee_id = 'mov:' || (select private.employee_id()));

-- Leave: employees can only ask for their own, always as pending. They read and withdraw
-- requests through /api/leave-requests.
create policy employee_request_leave on public.leave_requests for insert to anon, authenticated
  with check (employee_id::text = (select private.employee_id()) and status = 'pending');

-- Tasks, announcements and roles share one table.
create policy member_read on public.tasks for select to anon, authenticated
  using ((select private.is_member()) and private.task_kind(id, owner_uid, data) <> 'role');
create policy employee_add on public.tasks for insert to anon, authenticated
  with check ((select private.is_member()) and owner_uid = (select private.uid())
    and private.task_kind(id, owner_uid, data) = 'task');
create policy employee_change on public.tasks for update to anon, authenticated
  using ((select private.is_member()) and private.task_kind(id, owner_uid, data) <> 'role')
  with check ((select private.is_member()) and private.task_kind(id, owner_uid, data) <> 'role');
create policy employee_delete_own on public.tasks for delete to anon, authenticated
  using ((select private.is_member()) and private.task_kind(id, owner_uid, data) = 'task'
    and (owner_uid = (select private.uid())
      or data->>'createdByEmployeeId' = (select private.employee_id())));

-- Projects: finishing a task updates its project's progress, so employees may change that only.
create policy member_read on public.projects for select to anon, authenticated
  using ((select private.is_member()));
create policy employee_progress on public.projects for update to anon, authenticated
  using ((select private.is_member())) with check ((select private.is_member()));

-- Activity log: everyone adds entries under their own name, admins read them, and nobody can
-- remove entries from the last 7 days.
drop policy admin_all on public.activity_logs;
create policy member_add on public.activity_logs for insert to anon, authenticated
  with check ((select private.is_member()) and data->>'actorUid' = (select private.uid()));
create policy admin_read on public.activity_logs for select to anon, authenticated
  using ((select private.is_admin()));
create policy admin_prune on public.activity_logs for delete to anon, authenticated
  using ((select private.is_admin()) and created_at < now() - interval '7 days');

-- Limits that depend on what changed, which policies cannot express.
create or replace function private.guard_employee_changes() returns trigger
language plpgsql set search_path = '' as $$
declare
  kind text;
  allowed text[];
begin
  -- No Firebase user means the server or the SQL editor.
  if private.uid() is null or private.is_admin() then return new; end if;
  if tg_table_name = 'projects' then
    allowed := array['status','progress','updatedAt','updatedBy'];
  else
    kind := private.task_kind(old.id, old.owner_uid, old.data);
    if new.id <> old.id or new.owner_uid <> old.owner_uid
       or private.task_kind(new.id, new.owner_uid, new.data) <> kind then
      raise exception 'You cannot change who owns this item.' using errcode = '42501';
    end if;
    if kind <> 'announcement' then return new; end if;
    allowed := array['seenBy','popupDismissedBy','updatedAt','updatedBy'];
  end if;
  if new.id <> old.id or (new.data - allowed) is distinct from (old.data - allowed) then
    raise exception 'Only an administrator can change this.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.guard_employee_changes from public;

drop trigger if exists guard_employee_changes on public.tasks;
create trigger guard_employee_changes before update on public.tasks
  for each row execute function private.guard_employee_changes();
drop trigger if exists guard_employee_changes on public.projects;
create trigger guard_employee_changes before update on public.projects
  for each row execute function private.guard_employee_changes();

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

select 'Schema is up to date and the database is locked.' as result;
