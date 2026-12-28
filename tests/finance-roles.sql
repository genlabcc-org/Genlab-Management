-- Run on a disposable database after supabase/schema.sql. No persistent test records.
begin;
insert into public.organizations(id,data) values ('g','{"name":"Genlab"}'), ('m','{"name":"Mark 9"}');
insert into public.employees(id,email,data) values
  ('employee','staff@example.test','{"organizationId":"g","accessRole":"admin","permissions":["finance-payroll"]}'),
  ('new','new@example.test','{"organizationId":"m"}');
insert into public.users(id,data) values
  ('manager','{"role":"admin","email":"manager@example.test"}'),
  ('operator','{"role":"admin","email":"operator@example.test","permissions":["finance-reports"]}');
do $$
begin
  if has_table_privilege('anon','public.users','UPDATE') or
     has_table_privilege('authenticated','public.users','INSERT') or
     has_table_privilege('anon','public.users','DELETE') or
     has_table_privilege('anon','public.finance_access','SELECT') or
     has_function_privilege('anon','public.user_access(text,text,text,jsonb)','EXECUTE')
    then raise exception 'Direct browser privilege'; end if;
end $$;

set local role service_role;
do $$
declare
  mgr text := 'manager@example.test';
  op text := 'operator@example.test';
  login_result jsonb;
begin
  if (select count(*) from public.finance_access where uid='manager'
    and 'finance-payroll'=any(permissions) and cardinality(permissions)=6) <> 2
    then raise exception 'Missing default pages'; end if;
  if (select count(*) from public.finance_access where uid='operator'
      and permissions=array['finance-reports']) <> 2 then raise exception 'Custom access ignored'; end if;
  begin
    perform public.user_access('operator',op,'permissions','{"id":"operator","permissions":["finance-payroll"]}');
    raise exception 'Self promotion allowed';
  exception when insufficient_privilege then null; end;
  perform public.user_access('manager',mgr,'permissions','{"id":"operator","permissions":["finance-payroll"]}');
  perform public.user_access('operator',op,'login','{"portal":"admin","permissions":[],"role":"employee"}');
  if (select count(*) from public.finance_access where uid='operator' and permissions=array['finance-payroll'])<>2
    then raise exception 'Payroll grant lost'; end if;
  perform public.user_access('manager',mgr,'permissions','{"id":"operator","permissions":[]}');
  if exists(select from public.finance_access where uid='operator' and cardinality(permissions)>0)
    then raise exception 'Empty selection must revoke all pages'; end if;
  perform public.user_access('manager',mgr,'role','{"id":"operator","role":"employee"}');
  if exists(select from public.finance_access where uid='operator') then raise exception 'Demotion failed'; end if;

  login_result := public.user_access('staff','staff@example.test','login','{"portal":"employee","role":"admin","verified":true}');
  if (login_result->>'canAccessAdmin')::boolean or
    (select count(*) from public.finance_access where uid='staff')<>1 or not exists(
      select from public.finance_access where uid='staff' and employee_id='employee'
      and organization_id='g' and cardinality(permissions)=0)
    then raise exception 'Employee access leaked'; end if;
  perform public.user_access('manager',mgr,'role','{"id":"staff","role":"admin"}');
  if (select count(*) from public.finance_access where uid='staff' and 'finance-payroll'=any(permissions))<>2
    then raise exception 'Promotion failed'; end if;
  if exists(select from public.finance_access where uid='staff' and organization_id='m' and employee_id is not null)
    then raise exception 'Employee identity crossed organizations'; end if;
  perform public.user_access('manager',mgr,'role','{"employeeId":"new","role":"admin","email":"new@example.test"}');
  perform public.user_access('manager',mgr,'permissions','{"id":"admin:new@example.test","permissions":["finance-invoicing"]}');
  perform public.user_access('new-id','new@example.test','login','{"portal":"admin","verified":true}');
  if (select count(*) from public.finance_access where uid='new-id' and permissions=array['finance-invoicing'])<>2
    then raise exception 'Pending permissions lost'; end if;
  perform public.user_access('manager',mgr,'invite','{"email":"invite@example.test","name":"Invited"}');
  begin
    perform public.user_access('invited','invite@example.test','login','{"portal":"admin","verified":false}');
    raise exception 'Unverified invitation accepted' using errcode='23514';
  exception when raise_exception then null; end;
  perform public.user_access('invited','invite@example.test','login','{"portal":"admin","verified":true}');
  perform public.user_access('manager',mgr,'delete','{"id":"invited"}');
  if exists(select from public.finance_access where uid='invited') then raise exception 'Delete failed'; end if;
end $$;
reset role;
update public.employees set data=data || '{"status":"Inactive"}' where id='employee';
do $$
begin
  if exists(select from public.finance_access where uid='staff') then raise exception 'Inactive employee access'; end if;
end $$;
rollback;
