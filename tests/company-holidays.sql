-- Run on a disposable database after supabase/schema.sql.
begin;
insert into public.employees(id,email) values ('staff','staff@example.test');
insert into public.users(id,data) values
  ('staff','{"role":"employee","email":"staff@example.test","employeeId":"staff"}'),
  ('hr','{"role":"admin","email":"hr@example.test","permissions":["people-leaves"]}'),
  ('sales','{"role":"admin","email":"sales@example.test","permissions":["sales-clients-list"]}'),
  ('admin','{"role":"admin","email":"admin@example.test"}');

set local role authenticated;
do $$
declare
  claims jsonb := '{"iss":"https://securetoken.google.com/genlab-management-1e31a","aud":"genlab-management-1e31a"}';
  account text;
  holiday_id uuid;
begin
  perform set_config('request.jwt.claims', (claims || '{"sub":"hr","email":"hr@example.test"}')::text, true);
  insert into public.company_holidays(date,name,type) values ('2027-01-01','New Year','public')
    returning id into holiday_id;
  begin
    insert into public.company_holidays(date,name,type) values ('2027-01-01','Duplicate','company');
    raise exception 'Duplicate date accepted';
  exception when unique_violation then null; end;
  update public.company_holidays set date='2027-01-02',name='Break',type='company' where id=holiday_id;
  if not found then raise exception 'HR cannot edit holiday'; end if;

  foreach account in array array['staff','sales','outsider'] loop
    perform set_config('request.jwt.claims',
      (claims || jsonb_build_object('sub',account,'email',account || '@example.test'))::text, true);
    if exists(select from public.company_holidays where date='2027-01-02' and name='Break')
       <> (account <> 'outsider') then raise exception 'Wrong read access for %',account; end if;
    begin
      insert into public.company_holidays(date,name,type) values ('2027-02-01','Blocked','optional');
      raise exception 'Unexpected insert by %',account;
    exception when insufficient_privilege then null; end;
    update public.company_holidays set name='Blocked' where id=holiday_id;
    if found then raise exception 'Unexpected update by %',account; end if;
    delete from public.company_holidays where id=holiday_id;
    if found then raise exception 'Unexpected delete by %',account; end if;
  end loop;

  perform set_config('request.jwt.claims', (claims || '{"sub":"admin","email":"admin@example.test"}')::text, true);
  delete from public.company_holidays where id=holiday_id;
  if not found then raise exception 'Full admin cannot delete holiday'; end if;
end $$;
rollback;
