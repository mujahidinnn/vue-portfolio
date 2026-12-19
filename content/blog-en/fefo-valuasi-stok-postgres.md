---
title: "FEFO and FIFO/Average Stock Valuation in Postgres"
description: How StockDesk, the warehouse system I built, allocates stock by expiry date and computes FIFO cost of goods and moving average right in the database.
date: 2026-12-03
thumbnail: /blog/fefo-valuasi-stok-postgres.webp
---

StockDesk is a warehouse management system I built with React and Supabase. The two questions it has to answer sound alike, but they are different concerns.

1. **Which physical goods get picked first?** This is about picking. FEFO (*first expired, first out*).
2. **What is the value of the goods that left and the goods that remain?** This is about accounting. FIFO or *average*.

I put both in Postgres functions. The TypeScript versions live in `src/lib/fefo.ts` and `src/lib/valuation.ts`, but those are only reference copies. The source of truth is the SQL.

## 1. Stock only changes through movements

The foundation is the `t_stock_movements` table. Every goods receipt, issue, or bin transfer is one row, and that row can't be changed or deleted. A `BEFORE INSERT` trigger updates `t_stock_balances`, which stores `qty_on_hand` and `qty_reserved` per location, SKU, batch, and owner.

```sql
CHECK (qty_on_hand >= 0 AND qty_reserved >= 0 AND qty_reserved <= qty_on_hand)
```

The client has no insert rights on the ledger. Every RPC that changes stock goes through `post_stock_movement()`, and that function itself has its execute right revoked from the `authenticated` role. The direction of a movement is determined from its locations. Only `to_location_id` means goods came in, only `from_location_id` means goods went out, and both means an internal transfer with no change in value.

## 2. FEFO lives in the ORDER BY

When a pick list is created, `generate_pick_list()` looks for balances that can be picked for each order line.

```sql
SELECT sb.id, sb.location_id, sb.batch_id, sb.qty_on_hand - sb.qty_reserved AS free
  FROM t_stock_balances sb
  JOIN m_locations l ON l.id = sb.location_id
  LEFT JOIN m_batches mb ON mb.id = sb.batch_id
 WHERE sb.warehouse_id = v_wh AND sb.sku_id = ol.sku_id AND sb.owner_id = ol.owner_id
   AND l.bin_type IN ('storage', 'picking') AND l.is_active AND NOT l.is_counting
   AND sb.qty_on_hand - sb.qty_reserved > 0
   AND (mb.expiry_date IS NULL OR mb.expiry_date >= company_today() + v_shelf)
 ORDER BY CASE WHEN ol.track_expiry THEN mb.expiry_date END NULLS LAST,
          mb.received_at NULLS LAST, l.pick_sequence, sb.id
 FOR UPDATE OF sb
```

For SKUs that track expiry, the nearest expiry date wins. For other SKUs, the `CASE` yields `NULL` on every row, so the order falls back to the batch's `received_at`, which is FIFO. If there is still a tie, the bin's `pick_sequence` decides.

The `WHERE` filter is just as important. `v_shelf` comes from the `min_shelf_life_days` setting, so batches that are already expired or have less remaining life than the limit are never offered. Bins being counted during stock opname (`is_counting`) are skipped as well.

The query result is then consumed one row at a time.

```sql
EXIT WHEN v_need <= 0;
v_take := least(v_need, b.free);
UPDATE t_stock_balances SET qty_reserved = qty_reserved + v_take, updated_at = now() WHERE id = b.id;
INSERT INTO _alloc VALUES (ol.id, ol.sku_id, b.batch_id, b.location_id, b.id, v_take);
v_need := v_need - v_take;
```

At this stage the stock hasn't moved, it is only *reserved*. If the free stock isn't enough, the order line is partially allocated. The `pick` movement is only recorded when the picker confirms, and a short pick must come with a reason.

## 3. Two pickers, one stock

Without a lock, two pick lists created at the same time can promise the same units. `FOR UPDATE` solves that, but locking in FEFO order opens up a deadlock risk. So before allocation, all candidate balances are locked first in a neutral order.

```sql
-- Lock the candidate balances in id order first, so two pickers never deadlock on FEFO order.
PERFORM 1 FROM t_stock_balances
  WHERE warehouse_id = v_wh AND sku_id IN (SELECT sku_id FROM t_sales_order_lines WHERE order_id = ANY (p_order_ids))
  ORDER BY id FOR UPDATE;
```

The orders are locked too, and in the security fix migration I moved the status check to *after* the lock, so an order cancelled in between doesn't get allocated.

## 4. Cost layers and average, recorded together

Valuation doesn't follow the batch the picker took. It has its own structure. `t_cost_layers` (one layer per goods receipt, with `qty_remaining` and `unit_cost`) and `m_sku_costs` (the running average and the last purchase price). Both are grouped per SKU and owner, across warehouses. Consigned stock owned by a client is skipped entirely. Its quantity is recorded, but its value isn't a company asset.

When goods come in, a new layer is created and the average is recalculated. `v_basis` is the total `qty_remaining` before the new layer.

```sql
UPDATE m_sku_costs
   SET avg_cost = round((v_basis * avg_cost + m.qty * v_unit) / (v_basis + m.qty), 4),
       last_cost = CASE WHEN p_unit_cost IS NOT NULL THEN p_unit_cost ELSE last_cost END,
```

If a receipt has no price yet, the last purchase price (or the running average) is used, and for company-owned goods the layer is marked `is_estimate`.

When goods go out, layers are consumed starting from the oldest.

```sql
FOR l IN SELECT * FROM t_cost_layers
          WHERE sku_id = m.sku_id AND owner_id = m.owner_id AND qty_remaining > 0
          ORDER BY received_at, id FOR UPDATE LOOP
  EXIT WHEN v_rest <= 0;
  v_take := least(v_rest, l.qty_remaining);
  UPDATE t_cost_layers SET qty_remaining = qty_remaining - v_take WHERE id = l.id;
  v_fifo := v_fifo + v_take * l.unit_cost;
  v_rest := v_rest - v_take;
END LOOP;
```

Then one `t_cogs_entries` row stores `cost_fifo` **and** `cost_average` together. Switching the method in settings doesn't require recomputing the cost of goods history. If every layer runs out, the average is reset to zero so the next receipt starts clean.

## 5. Stock value as of a date, and prices that arrive late

For valuation as of a particular date, quantities are summed again from the ledger up to that date. The average method takes the last entry from `t_avg_cost_log`. The FIFO method reasons that if the oldest goods leave first, the remaining stock must come from the *newest* layers.

```sql
(SELECT sum(least(n.qty_in, greatest(co.qty - n.newer, 0)) * n.unit_cost)
   FROM (SELECT c.qty_in, c.unit_cost,
                COALESCE(sum(c.qty_in) OVER (ORDER BY c.received_at DESC, c.id DESC
                                             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS newer
           FROM t_cost_layers c
          WHERE c.sku_id = co.sku_id AND c.owner_id = co.owner_id AND c.received_at <= p_as_of) n) / co.qty
```

`newer` is the number of units in the newer layers. Each layer only contributes as much as the remaining quantity that hasn't been "filled" yet.

Prices that arrive afterwards are handled by `revalue_receipt()`. The part still in the warehouse gets the new price, while the part that has already left is booked today as cost of goods of the `revaluation` type. For average, the same difference as FIFO is used as an approximation, without a full replay.

Closed periods are safe from all of this. The `guard_period_lock` trigger rejects movements and cost of goods entries dated inside them, and a receipt in a locked period can't be revalued.

## 6. One fixture to prove the numbers

`supabase/tests/stock_valuation_smoke.sql` runs a small scenario identical to its TypeScript unit test, which is receive 100 @ 10,000, receive 50 @ 12,000, issue 120, receive 30 @ 11,000, issue 40.

- Cost of the first issue. FIFO 1,240,000, average 1,280,000.
- Cost of the second issue. FIFO 470,000, average 433,333.34.
- Value of the remaining 20 units. FIFO 220,000, average 216,666.67.

Because Postgres `numeric` is exact and the rounding is set explicitly (unit price to 4 decimals, money to 2 decimals), the tests can compare down to the last cent.

## Lessons

- Separate the physical picking order (FEFO) from the cost order (cost layers). They don't have to point at the same batch.
- Reserve first, move the stock later. `qty_reserved` plus the `CHECK` constraint keeps stock from being promised twice.
- If a business order (FEFO) is used to lock rows, lock first in a fixed order such as `id` to avoid deadlocks.
- Store FIFO and average cost of goods when the transaction happens, don't reconstruct it when the report is opened.
- Write the assumptions in code comments. If the history grows large, valuation as of a date can be sped up with a stock value snapshot table.

## Read also

- [Omnichannel, one catalog, one stock](/blog/omnichannel-satu-stok-satu-harga)
- [Enforcing permissions in the database with Supabase RLS](/blog/supabase-rls-permission-di-database)
- [The immutable ledger and maker-checker](/blog/buku-besar-immutable-maker-checker)
