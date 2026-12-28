-- Run on a disposable database after supabase/schema.sql. No persistent test records.
begin;
do $$
declare
  org text := gen_random_uuid()::text;
  doc text := gen_random_uuid()::text;
  inv jsonb := '{"number":"INV-1","date":"2026-04-01","amount":"10000"}';
  rev bigint;
begin
  if has_table_privilege('anon','public.finance_records','SELECT')
    or has_table_privilege('authenticated','public.finance_history','SELECT')
    or has_table_privilege('anon','public.finance_access','INSERT')
    or has_table_privilege('anon','public.reimbursements','SELECT')
    or has_function_privilege('anon','public.save_finance_record(text,text,text,integer,bigint,jsonb,jsonb,boolean,text,text)','EXECUTE')
    then raise exception 'Unexpected client access'; end if;
  perform public.save_finance_record(org,doc,'invoice',0,0,inv,null,false,'test','test');
  select max(sequence) into rev from public.finance_history where organization_id=org;
  begin
    perform public.save_finance_record(org,doc,'invoice',1,0,inv,null,false,'test','test');
    raise exception 'Accepted a stale workspace';
  exception when serialization_failure then null;
  end;
  begin
    perform public.save_finance_record(org,gen_random_uuid()::text,'invoice',0,rev,
      inv || '{"number":"inv-1","date":"2027-03-31"}'::jsonb,null,false,'test','test');
    raise exception 'Accepted a duplicate in the same financial year';
  exception when unique_violation then null;
  end;
  perform public.save_finance_record(org,gen_random_uuid()::text,'invoice',0,rev,
    inv || '{"date":"2027-04-01"}'::jsonb,null,false,'test','test');
  select max(sequence) into rev from public.finance_history where organization_id=org;
  perform public.save_finance_record(org,doc,'invoice',1,rev,'{}',null,true,'test','test');
  if (select count(*) from public.finance_history where record_id=doc) <> 2
    or not exists(select 1 from public.finance_records where id=doc and deleted_at is not null and data=inv)
    then raise exception 'Archive or audit trail failed'; end if;
end $$;
rollback;
