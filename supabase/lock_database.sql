-- LAST STEP: run once, after the matching app version is live. Then delete this file, because
-- schema.sql already contains everything here. An emergency undo is at the bottom.
begin;

do $$
declare
  tables text[] := array['users','employees','attendance','leave_requests','projects','clients',
    'organizations','activity_logs','catalog_items','leads','deals','tasks'];
  admin_only text[] := array['catalog_items','leads','deals'];
  admin_write text[] := array['clients','organizations'];
  t text;
  p record;
begin
  if to_regclass('public.employee_directory') is null then
    raise exception 'The employee_directory view is missing. Run schema.sql instead.';
  end if;
  create table if not exists private.policy_backup as
    select now() as saved_at, * from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = any(tables);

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

-- Attendance: employees read their own days and log their own movements. Scans are saved
-- by the server, so nobody can edit their own check-in or check-out.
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

notify pgrst, 'reload schema';
commit;

select 'Step 2 done. The database is locked.' as result;

-- EMERGENCY UNDO: only if people cannot work. It reopens the tables to anyone with the public
-- key. Copy the text between the markers into the SQL Editor and run it.
/* ----- copy from here -----
begin;
do $$
declare t text;
begin
  foreach t in array array['users','employees','attendance','leave_requests','projects','clients',
    'organizations','activity_logs','catalog_items','leads','deals','tasks'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('drop policy if exists emergency_open on public.%I', t);
    execute format('create policy emergency_open on public.%I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;
commit;
select 'Database is OPEN again. Run this file again to lock it.' as result;
----- to here ----- */
