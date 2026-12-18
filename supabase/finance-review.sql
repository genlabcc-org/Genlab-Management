-- Read-only checks for a trusted database administrator after the migration.
-- Validate the old spending organization, especially for transferred employees.
select r.id, r.data->>'employeeId' as employee_id, r.data->>'expenseDate' as expense_date,
       r.data->>'amount' as original_amount, r.data->>'status' as original_status,
       e.data->>'organizationId' as current_employee_org, f.organization_id as imported_org,
       case when f.id is null then 'Check employee, organization, ID, date and amount'
            when length(r.data#>>'{receipt,dataUrl}') > 4194400 then 'Review large legacy document'
            else 'Imported' end as review
from public.reimbursements r
left join public.employees e on e.id=r.data->>'employeeId'
left join public.finance_records f on f.id=r.id and f.kind='claim'
order by f.id is not null, expense_date;

select organization_id, snapshot->>'status' as status, count(*) as imported,
       sum((snapshot->>'amount')::numeric) as original_amount
from public.finance_history where action='Imported'
group by 1,2 order by 1,2;

-- Review these counts before granting anyone access.
select organization_id, count(*) as members,
       count(*) filter (where 'finance-payroll'=any(permissions)) as payroll_users
from public.finance_access group by 1;
