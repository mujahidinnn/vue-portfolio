---
title: "Supabase RLS and Enforcing Permissions in the Database, Not Just the UI"
description: How I moved WorkDesk's access rules (leave, overtime, payroll) into Row Level Security and Postgres triggers, complete with SQL smoke tests.
date: 2026-12-01
thumbnail: /blog/supabase-rls-permission-di-database.webp
---

WorkDesk is a daily report and HRIS app for small teams, where employees write work reports, clock in, and submit leave or overtime requests, then a Manager or Admin approves them. There is also monthly payroll with payslips. That means there is data that must not leak (other people's salaries) and actions that must not be cheated (approving your own request).

The frontend is React calling Supabase directly from the browser. This is where the trap is. `VITE_SUPABASE_URL` and the *publishable key* really are public. Anyone who opens DevTools can copy them and call the Supabase REST API without going through my UI. So hiding the "Approve" button from regular employees is not a safeguard at all.

The principle I hold in this project, which I also wrote in `GUIDELINE.md`, is that **data rules live in the database**. The UI only hides actions that the database would reject anyway.

## 1. The policy pattern, own rows vs approver

Almost every request table uses the same pattern. An employee may create and edit their own rows, but only while the status is still `Pending` or `Rejected`. Managers and Admins may edit rows that belong to **other people**. Here is the insert policy for leave.

```sql
CREATE POLICY leave_insert ON public.t_leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'Pending');
```

Two conditions at once. You cannot submit on behalf of someone else, and you cannot insert directly with the status `Approved`. For overtime the conditions are stricter. `approved_by IS NULL` and `rejection_note IS NULL` are also required on insert.

The update policy separates two paths.

```sql
CREATE POLICY leave_update ON public.t_leave_requests
  FOR UPDATE TO authenticated
  USING (
    (user_id = auth.uid() AND status IN ('Pending', 'Rejected'))
    OR (user_id <> auth.uid() AND <user is Admin/Manager>)
  )
  WITH CHECK (
    (user_id = auth.uid() AND status = 'Pending')
    OR (user_id <> auth.uid()
        AND (approved_by IS NULL OR approved_by = auth.uid())
        AND <user is Admin/Manager>)
  );
```

The key is `user_id <> auth.uid()` on the approver path. An Admin who submits leave still cannot approve their own leave, because for their own row they only fit the first path, and that path only allows the `Pending` status. `approved_by = auth.uid()` also stops an approver from putting someone else's name as the approver.

## 2. Helper functions to keep policies readable

If every policy rewrites the join from `profiles` to `m_roles`, migrations get messy fast. So I wrapped the frequently used checks into small SQL functions.

```sql
CREATE FUNCTION public.is_payroll_officer() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p JOIN m_roles r ON r.id = p.role_id
    WHERE p.id = auth.uid() AND r.role_name IN ('Admin', 'Manager')
  );
$$;
```

`SECURITY DEFINER` makes the function run with its owner's rights, so it can read `profiles` without being blocked by that table's own RLS (and without the risk of policies calling each other recursively). It has a mandatory partner. `SET search_path`, so nobody can slip in a fake table named `profiles` in another schema.

There is also `has_permission(feature, action)`, which reads the permission matrix per role (`t_role_permissions`) and per user overrides (`t_user_access_override`), with the override winning. Policies become short.

```sql
CREATE POLICY attendance_update ON public.t_attendance
  FOR UPDATE TO authenticated
  USING (has_permission('attendance', 'update') AND NOT period_is_locked(date))
  WITH CHECK (has_permission('attendance', 'update') AND NOT period_is_locked(date));
```

Payslips use a combination of both. Payroll officers can read all rows, employees can only read their own, and only after the payroll run has the status `Finalized`. Payroll officers also cannot change their own salary (`profile_id <> auth.uid()` in `t_employee_rates`).

## 3. Triggers for rules RLS cannot express

RLS works per row, not per column. The policies above allow a Manager to update other people's leave, but they do not stop the Manager from also changing the dates or overtime hours. For that I use a `BEFORE UPDATE` trigger.

```sql
IF auth.role() <> 'service_role' AND auth.uid() <> OLD.user_id
   AND (to_jsonb(NEW) - ARRAY['status','approved_by','rejection_note','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','approved_by','rejection_note','updated_at']) THEN
  RAISE EXCEPTION 'Approvers can only change the status and rejection note';
END IF;
```

The `to_jsonb(row) - ARRAY[...]` trick compares all columns except the ones an approver is allowed to change. If the table gets a new column tomorrow, the new column is protected automatically.

Other rules that live in triggers. Periods locked by an admin cannot be changed (`period_is_locked`), and role changes are checked by rank. Someone cannot change their own role, can only change the role of someone ranked below them, and cannot grant a role equal to or above their own.

## 4. The frontend stays simple

Because all the rules are in the database, the frontend code does not need to repeat the logic. The approve leave function is just a regular update.

```ts
export async function approveLeave(id: number) {
  const approvedBy = await sessionUserId();
  const { error, count } = await supabase
    .from("t_leave_requests")
    .update({ status: "Approved", approved_by: approvedBy, rejection_note: null }, { count: "exact" })
    .eq("id", id);
  if (error) throw error;
  if (count === 0) throw new Error("You cannot review this leave request");
}
```

One thing that confused me for a while. When a row does not pass `USING`, Postgres does **not** throw an error. The update succeeds with 0 rows. That is why I ask for `count: "exact"` and treat `count === 0` as a rejection, so the user does not see a "success" toast when nothing changed.

On the UI side, `resolvePermissions()` merges role permissions and overrides with the same rules as `has_permission`, then the router wraps pages with `guarded("attendance", ...)`. That is purely for convenience. It hides menus and buttons that would certainly be rejected.

## 5. Proving it with SQL smoke tests

Security rules that are not tested will sooner or later break silently. In `supabase/tests/` there are several smoke test files (`security_smoke.sql`, `payroll_smoke.sql`, `board_smoke.sql`, and others). The `scratch_db.sh` script starts a throwaway Supabase Postgres in Docker, applies all migrations, then replaces `auth.uid()` so it reads the `test.uid` setting. That way a single test can "log in" as any user.

```sql
SET LOCAL ROLE authenticated;
PERFORM set_config('test.uid', '<admin uuid>', true);
BEGIN
  UPDATE t_overtime_business_trips
     SET status = 'Approved', approved_by = '<admin uuid>'
   WHERE id = 9001; -- the admin's own overtime
  RAISE EXCEPTION 'FAIL 5: an admin approved their own overtime';
EXCEPTION WHEN insufficient_privilege THEN
  NULL; -- must be rejected
END;
```

Every case is written as an attack, namely an employee editing someone else's report, a backdated check-in, an approver changing overtime hours, a payroll officer raising their own salary. If the database accepts it, the test fails with a clear `FAIL` message.

Hardening continues in separate migrations as well. For example `security_hardening_sync.sql` replays policy fixes for databases that are already running, and `log_client_error` (callable without logging in, to record failed logins) is limited to 20 rows per minute so it cannot be used to flood the table.

## Lessons

- A public Supabase key means a public API. Assume every table can be called directly, then write the policies from there.
- RLS for "which rows", triggers for "which columns" and status transitions.
- `SECURITY DEFINER` helpers keep policies short, as long as they always come with `SET search_path`.
- An update rejected by RLS returns 0 rows, not an error. Check `count` in the frontend.
- Write tests as break-in attempts, not just "the feature works".

As a result, the WorkDesk frontend can stay thin, meaning the data hooks only call `supabase.from(...)`, and if a UI bug shows the wrong button, the database is still the last guard.

## Read also

- [Immutable ledger and maker-checker](/blog/buku-besar-immutable-maker-checker)
- [FEFO and stock valuation in Postgres](/blog/fefo-valuasi-stok-postgres)
- [Omnichannel, one catalog, one stock](/blog/omnichannel-satu-stok-satu-harga)
