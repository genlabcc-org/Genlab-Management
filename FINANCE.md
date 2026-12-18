# Manual Finance setup

The app stores manual records in Supabase. No Google account integration, bank credentials or payment processing is involved. Use **Payments Received** to enter cash received, allocate it across invoices and record any TDS separately. Leave all or part of the cash unallocated for an advance. Reopen the payment to apply the credit later.

## Deploy to a test environment first

1. Back up the existing database and check that organizations, employees, users, clients and catalog items exist. If the legacy reimbursements table is missing, the migration creates an empty private archive. On an empty database, apply the base `supabase/schema.sql` first. Use the existing project migration process for an established database.
2. Set the server's `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`) for the same Supabase project as `VITE_SUPABASE_URL`. The app also needs the existing `VITE_FIREBASE_API_KEY`. Put the secret only in the ignored local `.env.local` or deployment secrets. Never use a frontend prefix for it. Restart Vite after local changes. The Vite middleware and Vercel function both handle `/api/finance`.
3. Review existing reimbursement records, especially employees who changed organizations. Obtain any browser-only entries from the originating device before retiring the old page. The old fallback used the local storage key `genlab_reimbursements_v1`. No data is uploaded from browsers automatically.
4. Apply [the migration](supabase/migrations/20261218090000_manual_finance.sql) in the Supabase SQL editor. Coordinate the cutover with the app update because the migration closes direct browser access to legacy claims. The original table remains intact. Existing employee IDs map to the employee's current organization. Missing or conflicting links are skipped. Run [the read-only review](supabase/finance-review.sql) as a database administrator, verify every imported organization and resolve skipped rows before granting access. Rerunning the import preserves previously copied IDs. Correct already-imported mistakes explicitly.
5. Grant access to verified Firebase UIDs in the trusted database, as described below. Test with separate users and organizations. Deploy the matching frontend and server together. A missing credential, migration or grant produces an error instead of a local-only save.

### Local key setup with the Supabase CLI

After the migration, an administrator signed in to the linked project can run `node scripts/configure-finance.mjs` from the project root. It verifies that the project reference matches the application URL, checks table access without fetching records and writes the server key to a new, Git-ignored `.env.local` with owner-only permissions. If a server key is already configured it only checks access. It never overwrites an existing file or grants a membership. Restart the dev server after setting the key.

## Grant access

Use the Firebase UID after the user signs in, the ID from `organizations`, and the employee ID from `employees`. Verify these against the intended organization. The browser-editable users table does not grant Finance membership. The existing admin role and page settings further restrict administrator access.

Example SQL for an authorized database administrator, with placeholders to replace before running.

```sql
-- Finance operator. Grant only required pages.
insert into public.finance_access(uid,organization_id,permissions)
values ('<operator-firebase-uid>', '<organization-id>',
  array['finance-invoicing','finance-payments','finance-expenses',
        'finance-reimbursements','finance-reports']);

-- Employee portal, own claims only. The employee email must match Firebase.
insert into public.finance_access(uid,organization_id,employee_id)
values ('<employee-firebase-uid>','<organization-id>','<employee-id>');

-- Only for a designated payroll administrator.
insert into public.finance_access(uid,organization_id,permissions)
values ('<payroll-firebase-uid>', '<organization-id>', array['finance-payroll']);
```

Use one membership per user and organization. For someone with both roles, set the employee ID and permissions on the same row. Grant `finance-reports` for read-only access to record summaries across the organization. Payroll is excluded unless the user also has `finance-payroll`. Only grant that permission to people who can edit the salary register. Change or revoke memberships directly in the trusted database when responsibilities change. Do not give the browser write access to this table.

## Pilot checks

- Save a ₹10,000 invoice. Record ₹6,000, allocate it, search by client and confirm ₹4,000 outstanding after refresh. Correct or archive the payment and check the invoice again. A linked invoice cannot be archived until the allocations are removed.
- Check that employee A can only see their own claims and attachments. Pending claims can be edited by their employee. Admins can record approval or rejection and payment manually. A paid claim appears once in Expenses and reports at the approved amount, using the paid date when available. Avoid entering the same cost manually as a second expense.
- Check monthly earnings and deductions. Net pay is their difference. Recording a paid date does not initiate a transfer. Only authorized payroll staff can retrieve stored payslips.
- Confirm organization filters, search, history, archived records and CSV totals against a sample of the team's current sheet. The module supports one PDF, JPG or PNG per record up to 3 MB, stored privately with the record. History keeps field snapshots and filenames, not prior document contents. Check oversized legacy receipts in the retained originals.
- Run `node --test tests/finance.test.js` and `npm run build`. The database smoke test in `tests/finance.sql` is for a disposable test database after migration. It rolls back its test data.

## Conventions

- Enter tax-inclusive invoice and expense totals. Tax is informational. Payment allocations reduce the balance by applied cash plus actual TDS. Positive balances past due are flagged using Asia/Kolkata dates.
- Invoice numbers are unique within an organization and April–March financial year. Payroll is unique by organization, employee and month. Archived entries are excluded from active totals. Filtered reports use current invoice balances and group currencies separately.
- The Finance API handles its own protected access, record history and file downloads. The original app's broad policies on other tables, including employee salary history, remain a separate security issue. Review them before expanding sensitive HR data.
