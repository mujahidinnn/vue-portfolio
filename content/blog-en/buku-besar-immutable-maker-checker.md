---
title: "A Ledger That Cannot Be Edited, Immutable Ledger and Maker-Checker in Postgres"
description: How I enforce immutable journals, debit = credit, two-person approval, and period close directly in a Supabase database.
date: 2026-12-01
thumbnail: /blog/buku-besar-immutable-maker-checker.webp
---

In FinDesk, the accounting module I built with Vue and Supabase, every document (invoices, bills, payments, depreciation) ends up in a single general ledger. If that ledger can be edited quietly, the financial reports can no longer be trusted. A balance sheet that "balances" after someone edited an old journal is not bookkeeping, it is cosmetics.

The rule I hold to is simple. **A posted journal is never edited or deleted**. Mistakes are corrected with a reversal journal. The challenge is that the rule must hold in the database, not just in the UI. Supabase exposes tables directly through the API, so a hidden "Edit" button protects nothing.

## Journal status and a single posting path

Every journal has the status `draft → submitted → posted → reversed`. Journal lines are also guarded at the column level.

```sql
CREATE TABLE public.t_journal_lines (
    journal_id bigint NOT NULL REFERENCES public.t_journals ON DELETE CASCADE,
    account_id bigint NOT NULL REFERENCES public.m_accounts,
    debit  numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    -- ...
    CHECK (NOT (debit > 0 AND credit > 0))
);
```

A line may hold only a debit **or** a credit, never both, and never a negative amount.

The more important part is that every posting in the app goes through **one function**, `gl_post_journal`. Invoices, payments, depreciation, and even the year-end closing journal call the same function (directly or through `gl_create`). So the validation only needs to be written once.

```sql
CREATE FUNCTION public.journal_check(p_id bigint, p_manual boolean) RETURNS numeric AS $$
BEGIN
  SELECT COALESCE(sum(debit), 0), COALESCE(sum(credit), 0),
         count(*) FILTER (WHERE debit > 0 OR credit > 0)
    INTO v_debit, v_credit, v_count FROM t_journal_lines WHERE journal_id = p_id;
  IF v_count < 2 OR v_debit = 0 THEN RAISE EXCEPTION 'JOURNAL_EMPTY'; END IF;
  IF v_debit <> v_credit THEN RAISE EXCEPTION 'JOURNAL_UNBALANCED'; END IF;
  -- accounts must be postable and active; manual journals may not touch control accounts
  RETURN v_debit;
END $$;
```

Once it passes, `gl_post_journal` locks the row with `SELECT ... FOR UPDATE`, finds the period through `posting_period(date)`, assigns a document number, then changes the status to `posted`. The client never decides the number, the totals, or the status. The `INSERT`/`UPDATE` privileges for the `authenticated` role are revoked and granted only on the draft columns.

```sql
REVOKE INSERT, UPDATE ON public.t_journals FROM authenticated;
GRANT INSERT (journal_date, kind, memo, reference) ON public.t_journals TO authenticated;
GRANT UPDATE (journal_date, kind, memo, reference) ON public.t_journals TO authenticated;
```

## Locking posted journals with a trigger

RLS already limits update/delete to `draft` journals only. But RLS does not apply to `SECURITY DEFINER` functions, and many of my RPCs use them. To make the immutability rule hold even for my own code, I use a `BEFORE UPDATE OR DELETE` trigger.

```sql
CREATE FUNCTION public.guard_journal() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'JOURNAL_LOCKED' USING errcode = '42501'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status IN ('posted', 'reversed') AND NOT (
       OLD.status = 'posted' AND NEW.status = 'reversed' AND NEW.reversed_by IS NOT NULL
       AND to_jsonb(NEW) - ARRAY['status','reversed_by','updated_at']
         = to_jsonb(OLD) - ARRAY['status','reversed_by','updated_at']) THEN
    RAISE EXCEPTION 'JOURNAL_LOCKED' USING errcode = '42501';
  END IF;
  RETURN NEW;
END $$;
```

The `to_jsonb(NEW) - ARRAY[...] = to_jsonb(OLD) - ARRAY[...]` trick is my favorite part. The only change allowed on a posted journal is `posted → reversed` with `reversed_by` filled in, and **every other column must be identical**. I do not need to list the columns one by one, so a column added later is locked automatically.

Journal lines have a similar trigger (`guard_journal_line`), which rejects insert, update, or delete when the parent journal is not `draft`.

## Corrections through a reversal journal

Since journals cannot be edited, corrections are made with `gl_reverse`. It creates a new journal of kind `reversal` with debit and credit swapped, posts it through the same path, and then marks the original journal.

```sql
INSERT INTO t_journals (kind, journal_date, memo, reference, source_type, source_id, reversal_of)
VALUES ('reversal', v_date, COALESCE(p_memo, 'Pembalik ' || j.doc_no), j.doc_no, j.source_type, j.source_id, j.id)
RETURNING id INTO v_new;

INSERT INTO t_journal_lines (journal_id, line_no, account_id, debit, credit, ...)
SELECT v_new, line_no, account_id, credit, debit, ...   -- debit <-> credit
  FROM t_journal_lines WHERE journal_id = p_id;

PERFORM gl_post_journal(v_new);
UPDATE t_journals SET status = 'reversed', reversed_by = v_new WHERE id = p_id;
```

There is a detail about dates. If the original journal's period is still open, the reversal uses the same date. If it is already closed, the date falls on today, and the reversal date may not be earlier than the original journal (`REVERSAL_BEFORE_ORIGINAL`). From the UI, `reverse_journal` only allows manual journals. Journals from invoices or payments are cancelled through their own documents (`JOURNAL_FROM_SUBLEDGER`).

## Maker-checker, the creator cannot approve their own work

A manual journal is submitted with `submit_journal`. This function runs `journal_check` and checks the period first, so the approver does not receive a journal that is certain to fail. If the `require_journal_approval` setting is off, the journal is posted right away. If it is on, the status becomes `submitted` and the users with the right permission get a notification.

The decision lives in `decide_journal`.

```sql
IF NOT has_permission('approval', 'update') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
SELECT * INTO j FROM t_journals WHERE id = p_id FOR UPDATE;
IF j.status IS DISTINCT FROM 'submitted' THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
IF j.created_by = auth.uid() THEN RAISE EXCEPTION 'SELF_APPROVAL' USING errcode = '42501'; END IF;

IF p_approve THEN
  UPDATE t_journals SET approved_by = auth.uid() WHERE id = p_id;
  PERFORM gl_post_journal(p_id);
ELSE
  IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  UPDATE t_journals SET status = 'draft', reject_reason = p_reason WHERE id = p_id;
END IF;
```

`created_by` defaults to `auth.uid()`, and the insert policy requires `created_by = auth.uid()`, so the creator cannot forge their name. A rejection must include a reason, and the journal goes back to `draft` for its creator to fix. The same pattern is used for bills, payments above a threshold, and expense claims.

## Period close

`posting_period` is the last gate. Every posting looks up the period containing the journal date, then rejects it if the period or fiscal year is already closed (`PERIOD_CLOSED`), or if the period has not been created (`PERIOD_MISSING`). Only the year-end closing journal may pass, using `p_allow_closed`.

Closing a period with `close_period` has two conditions. All earlier months must already be closed (`PERIOD_PREVIOUS_OPEN`), and the month-end checklist must have no blocking items. Blocking items are documents still waiting for approval. Other items, such as depreciation that has not been run or bank transactions that have not been reconciled, only show up as reminders. Reopening a period (`reopen_period`) needs a higher permission, and is rejected if the fiscal year is already closed.

## The result

All the rules above have SQL smoke tests in `supabase/tests/`. An unbalanced journal must fail with `JOURNAL_UNBALANCED`, an update/delete on a posted journal must fail with `insufficient_privilege`, approval by the creator must be rejected, and posting into a closed month must hit `PERIOD_CLOSED`.

The biggest lessons for me.

- **A single posting path** means the validation is written once, and no document can slip into the ledger through another route.
- **RLS alone is not enough** when `SECURITY DEFINER` functions exist. A trigger is a line of defense that still holds for my own code.
- **The UI only hides buttons that the database would reject anyway.** If business logic exists only in the frontend, it is a suggestion, not a rule.

You can try the public demo at [findesk.mujahidin.my.id](https://findesk.mujahidin.my.id).

## Read also

- [FEFO and FIFO/Average stock valuation in Postgres](/blog/fefo-valuasi-stok-postgres)
- [Omnichannel, one catalog, one stock](/blog/omnichannel-satu-stok-satu-harga)
- [Enforcing permissions in the database with Supabase RLS](/blog/supabase-rls-permission-di-database)
