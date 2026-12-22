-- Users & Role is authoritative. The browser may subscribe to profiles, but
-- only the verified server can change roles, permissions or identity links.
begin;
drop policy if exists allow_all_users on public.users;
drop policy if exists read_users on public.users;
create policy read_users on public.users for select to anon, authenticated using (true);
revoke all on public.users from public, anon, authenticated;
grant select on public.users to anon, authenticated;
grant select, update on public.users to service_role;

create unique index if not exists users_account_email
  on public.users (lower(trim(data->>'email'))) where trim(data->>'email') <> '';

-- Preserve existing work-email links and the old employee permission fallback
-- once. Subsequent employee directory edits cannot grant admin pages.
update public.users u
set data = u.data || jsonb_build_object('employeeId', e.id) ||
  case when coalesce(jsonb_typeof(u.data->'permissions'),'null') = 'null'
            and jsonb_typeof(e.data->'permissions') = 'array'
       then jsonb_build_object('permissions',e.data->'permissions')
       else '{}'::jsonb end
from public.employees e
where lower(trim(e.email)) = lower(trim(u.data->>'email')) and trim(e.email) <> '';

-- An employee may belong to only one signed-in account, even after an
-- untrusted directory email edit.
create unique index if not exists users_employee_link
  on public.users ((data->>'employeeId')) where data->>'employeeId' is not null;

-- Keep the old manual list as a private backup, outside the access path.
do $$
begin
  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'finance_access'
  ) then
    alter table public.finance_access rename to finance_access_legacy;
  end if;
  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'finance_access_legacy'
  ) then
    revoke all on public.finance_access_legacy from public, anon, authenticated, service_role;
  end if;
end $$;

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
notify pgrst, 'reload schema';
commit;
