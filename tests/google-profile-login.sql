-- Run on a disposable database after supabase/schema.sql. No persistent test records.
begin;
insert into public.organizations(id,data) values ('studio','{"name":"Studio"}');
insert into public.employees(id,email,data) values
  ('employee','profile@gmail.com','{"organizationId":"studio"}'),
  ('inactive','inactive@gmail.com','{"organizationId":"studio","status":"Inactive"}');
insert into public.users(id,data) values
  ('old','{"email":"Profile@gmail.com","role":"admin","employeeId":"employee","provider":"google.com","permissions":["finance-payroll"]}'),
  ('disabled','{"email":"inactive@gmail.com","role":"admin","employeeId":"inactive","provider":"google.com"}'),
  ('other','{"email":"other@gmail.com","role":"employee","provider":"password"}');
insert into public.tasks(id,owner_uid) values ('task','old');
do $$
begin
  if has_function_privilege('anon','public.google_profile_login(text,text,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.google_profile_login(text,text,jsonb)','EXECUTE')
    then raise exception 'Browser access to login function'; end if;
end $$;
set local role service_role;
do $$
declare
  email_key text := 'profile@gmail.com';
  args jsonb := '{"verified":true,"provider":"google.com","portal":"employee"}';
  response jsonb;
begin
  -- Reproduce the old 409 with an existing account and a different Firebase UID.
  begin
    perform public.user_access('current',email_key,'login',args);
    raise exception 'Expected a conflict with legacy login';
  exception when unique_violation then null; end;
  begin
    perform public.google_profile_login('current',email_key,args || '{"verified":false}');
    raise exception 'Accepted unverified identity';
  exception when insufficient_privilege then null; end;
  begin
    perform public.google_profile_login('current',email_key,args || '{"provider":"password"}');
    raise exception 'Accepted password sign-in';
  exception when insufficient_privilege then null; end;
  begin
    perform public.google_profile_login('other',email_key,args);
    raise exception 'Accepted occupied UID' using errcode='23514';
  exception when raise_exception then null; end;
  begin
    perform public.google_profile_login('changed','inactive@gmail.com',args);
    raise exception 'Accepted inactive member' using errcode='23514';
  exception when raise_exception then null; end;
  if not exists(select from public.users where id='disabled') then raise exception 'Inactive link changed'; end if;
  response := public.google_profile_login('current',upper(email_key),args);
  if response->>'allowed' is distinct from 'true' or response->>'canAccessAdmin' is distinct from 'true'
    then raise exception 'Lost employee or admin portal'; end if;
  response := public.google_profile_login('current',email_key,args || '{"portal":"admin"}');
  if response->>'portal' is distinct from 'admin' or exists(select from public.users where id='old')
    or not exists(select from public.finance_access where uid='current' and employee_id='employee'
      and permissions=array['finance-payroll']) then raise exception 'Profile or permissions lost'; end if;
  begin
    perform public.google_profile_login('old',email_key,args);
    raise exception 'Allowed a second transfer' using errcode='23514';
  exception when raise_exception then null; end;
end $$;
reset role;
do $$
begin
  if not exists(select from public.tasks where id='task' and owner_uid='current')
    then raise exception 'Lost personal tasks'; end if;
end $$;
rollback;
