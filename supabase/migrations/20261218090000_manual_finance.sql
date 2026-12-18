-- Requires the existing GenLab base schema. Only the server may access these tables.
begin;
create table if not exists public.finance_access (
  uid text not null,
  organization_id text not null,
  employee_id text,
  permissions text[] not null default '{}',
  primary key (uid, organization_id)
);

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

alter table public.finance_access enable row level security;
alter table public.finance_records enable row level security;
alter table public.finance_history enable row level security;
revoke all on public.finance_access, public.finance_records, public.finance_history from public, anon, authenticated, service_role;
grant select on public.finance_access, public.finance_records, public.finance_history to service_role;

grant select on public.users, public.employees, public.organizations, public.clients, public.catalog_items to service_role;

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

-- Retain original claims as a private archive. Do not guess ownership from names.
-- Re-running this import after resolving missing employee links is safe.
-- Some installations never had the claims table (the previous page fell back to
-- browser storage). Keep an empty, locked archive there for the same review SQL.
create table if not exists public.reimbursements (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.reimbursements enable row level security;
drop policy if exists "allow_all_reimbursements" on public.reimbursements;
revoke all on public.reimbursements from public, anon, authenticated;
insert into public.finance_records(id,organization_id,kind,data,attachment,created_by,created_at,updated_at)
select r.id,o.id,'claim',jsonb_strip_nulls(jsonb_build_object(
  'employeeId',e.id,'party',coalesce(nullif(r.data->>'employeeName',''),e.data->>'name'),
  'date',r.data->>'expenseDate','category',r.data->>'category','description',r.data->>'purpose',
  'amount',r.data->>'amount','currency','INR','status',coalesce(r.data->>'status','pending'),
  'fileName',r.data#>>'{receipt,name}')),
  nullif(r.data->'receipt','null'::jsonb),coalesce(r.data->>'createdBy',r.data->>'submittedByUid','legacy'),
  r.created_at,r.updated_at
from public.reimbursements r join public.employees e on e.id=r.data->>'employeeId'
join public.organizations o on o.id=e.data->>'organizationId'
where r.data->>'amount' ~ '^[0-9]{1,11}([.][0-9]{1,2})?$'
  and r.data->>'expenseDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  and (nullif(r.data->>'organizationId','') is null or r.data->>'organizationId'=o.id)
  and r.id ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
on conflict(id) do nothing;
insert into public.finance_history(organization_id,record_id,version,actor,actor_uid,action,snapshot,changed_at)
select organization_id,id,version,'Legacy import',created_by,'Imported',data,updated_at
from public.finance_records where kind='claim' on conflict(record_id,version) do nothing;
commit;
