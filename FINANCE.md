# Manual Finance setup

The app stores manual records in Supabase. No Google account integration, bank credentials or payment processing is involved. Use **Payments Received** to enter cash received, allocate it across invoices and record any TDS separately. Leave all or part of the cash unallocated for an advance. Reopen the payment to apply the credit later.

## Deploy to a test environment first

1. Back up the existing database and check that organizations, employees, users, clients and catalog items exist. If the legacy reimbursements table is missing, the migration creates an empty private archive. On an empty database, apply the base `supabase/schema.sql` first. Use the existing project migration process for an established database.
2. Set the server's `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`) for the same Supabase project as `VITE_SUPABASE_URL`. For the shared Genlab database, use the same `VITE_FIREBASE_*` settings from `.env.example` on localhost and Vercel. The server checks that Firebase issued the session for `genlab-management-1e31a` before changing account links. Put the secret only in the ignored local `.env.local` or deployment secrets. Never use a frontend prefix for it. Restart Vite after local changes. The Vite middleware and Vercel function both handle `/api/finance` and `/api/users`. The server key is required for signing in and managing accounts.
3. Review existing reimbursement records, especially employees who changed organizations. Obtain any browser-only entries from the originating device before retiring the old page. The old fallback used the local storage key `genlab_reimbursements_v1`. No data is uploaded from browsers automatically.
4. Apply [the migration](supabase/migrations/20261218090000_manual_finance.sql) in the Supabase SQL editor. Coordinate the cutover with the app update because the migration closes direct browser access to legacy claims. The original table remains intact. Existing employee IDs map to the employee's current organization. Missing or conflicting links are skipped. Run [the read-only review](supabase/finance-review.sql) as a database administrator, verify every imported organization and resolve skipped rows before granting access. After the next migration, rerun only the import statements for any remaining rows. Correct already-imported mistakes explicitly.
5. Review existing admin roles, work email matches, and saved pages. Apply [the Users & Role migration](supabase/migrations/20261218120000_finance_user_roles.sql) once, followed by the [Google login migration](supabase/migrations/20261219090000_google_profile_login.sql). Deploy the matching frontend and both server functions together. Refresh open tabs. The migration preserves the old manual list in a private archive and replaces it with a read-only view. Direct browser writes to user profiles are disabled. Run the review again and confirm the expected page counts for each organization.

### Local key setup with the Supabase CLI

After the migration, an administrator signed in to the linked project can run `node scripts/configure-finance.mjs` from the project root. It verifies that the project reference matches the application URL, checks table access without fetching records and writes the server key to a new, Git-ignored `.env.local` with owner-only permissions. If a server key is already configured it only checks access. It never overwrites an existing file or grants a membership. Restart the dev server after setting the key.

## Manage access in Users & Role

- Open **Users & Role**, select an admin, choose the Finance pages, and click **Save access**. Every enabled Finance page applies to all organizations. An admin with no saved selection has full access, including Payroll. Saving **None** disables every admin page. Keep at least one admin with **Users & Role** enabled.
- Reports include payroll only when Payroll is also enabled. Payroll grants read and edit access. Employee portal users can submit and view their own claims in their assigned organization.
- Admin invitations require a verified Firebase email on first sign-in. Users are matched by Firebase UID and work email. An existing Gmail profile created with Google can reconnect once to its verified Google login when the Firebase UID has changed. Its permissions and personal tasks follow the profile. Linked inactive employees lose access. Changes to the employee directory cannot grant admin permissions.
- The server checks the signed-in account on each request. No separate Finance grants or per-user Vercel settings are needed.

## Loading Finance pages

The app reuses a list for up to 30 seconds when you revisit a page in the same organization. Choose **Refresh** to fetch changes made by a teammate immediately. Saving or archiving clears the lists for that organization so linked balances and reports update on the next view.

The cache lives in the current tab's memory. Changing account, portal or page permissions starts a fresh cache. Hovering or focusing a Finance link for 120 milliseconds starts a request that the page can reuse. Only the selected organization ID goes into session storage. Files and history always load from the server.

## Pilot checks

- Save a ₹10,000 invoice. Record ₹6,000, allocate it, search by client and confirm ₹4,000 outstanding after refresh. Correct or archive the payment and check the invoice again. A linked invoice cannot be archived until the allocations are removed.
- Check that employee A can only see their own claims and attachments. Pending claims can be edited by their employee. Admins can record approval or rejection and payment manually. A paid claim appears once in Expenses and reports at the approved amount, using the paid date when available. Avoid entering the same cost manually as a second expense.
- Check monthly earnings and deductions. Net pay is their difference. Recording a paid date does not initiate a transfer. Only authorized payroll staff can retrieve stored payslips.
- Confirm organization filters, search, history, archived records and CSV totals against a sample of the team's current sheet. The module supports one PDF, JPG or PNG per record up to 3 MB, stored privately with the record. History keeps field snapshots and filenames, not prior document contents. Check oversized legacy receipts in the retained originals.
- Run `node --test tests/*.test.js` and `npm run build`. Run `tests/finance.sql`, `tests/finance-roles.sql` and `tests/google-profile-login.sql` on a disposable test database after all three migrations. They roll back their test data.

## Conventions

- Enter tax-inclusive invoice and expense totals. Tax is informational. Payment allocations reduce the balance by applied cash plus actual TDS. Positive balances past due are flagged using Asia/Kolkata dates.
- Invoice numbers are unique within an organization and April–March financial year. Payroll is unique by organization, employee and month. Archived entries are excluded from active totals. Filtered reports use current invoice balances and group currencies separately.
- The Finance API handles its own protected access, record history and file downloads. The original app's broad policies on other tables, including employee salary history, remain a separate security issue. Review them before expanding sensitive HR data.
