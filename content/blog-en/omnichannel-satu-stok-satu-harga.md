---
title: "Omnichannel, One Catalog, One Stock, and Per-Channel Pricing"
description: How Sopi unifies the online store, the cashier, and B2B sales through a stock ledger and price books in Postgres, including how each channel calculates prices.
date: 2026-12-03
thumbnail: /blog/omnichannel-satu-stok-satu-harga.webp
---

Sopi is a sales system for multi-outlet retail, covering the online store, the cashier (POS) at outlets, and the B2B sales team. The target is one catalog, one stock count, one pricing logic, and one customer base. Without that, a promo applies in one channel but not in another, and stock only matches after a manual reconciliation.

The stack is Vue 3, Pinia, TanStack Query, and Supabase. For data access I use the same approach as in the [RLS article](/blog/supabase-rls-permission-di-database), so here I focus on stock and pricing.

## 1. One catalog

Every channel points to the same `m_products`. Alternative units live in `m_product_units` (with `factor`), barcodes in `m_product_barcodes`, and per-outlet settings such as `is_sellable` or `min_stock` in `m_product_outlets`. There is no separate "online product" table. POS lines, quotations, sales orders, and stock movements all use `product_id`.

## 2. One stock, a ledger, not an edited number

Stock is stored as a signed ledger in `t_stock_movements`. Receipts are positive and sales are negative. The direction of each type is locked by a constraint.

```sql
CHECK (CASE WHEN movement_type IN ('opening', 'receipt', 'pos_void', 'return_in', 'transfer_in') THEN qty > 0
            WHEN movement_type IN ('pos_sale', 'delivery', 'transfer_out') THEN qty < 0
            ELSE qty <> 0 END)
```

Ledger rows cannot be updated or deleted (the `guard_posted_immutable` trigger). The balance per outlet in `t_stock_levels` is only written by the `apply_stock_movement` trigger, and the client cannot write to either table. This is the core snippet.

```sql
INSERT INTO t_stock_levels (outlet_id, product_id, qty_on_hand) VALUES (NEW.outlet_id, NEW.product_id, NEW.qty)
ON CONFLICT (outlet_id, product_id)
DO UPDATE SET qty_on_hand = t_stock_levels.qty_on_hand + EXCLUDED.qty_on_hand, updated_at = now()
RETURNING qty_on_hand INTO v_qty;
IF v_qty < 0 AND NEW.qty < 0
   AND NOT (NEW.movement_type = 'pos_sale' AND (NEW.allow_negative OR (SELECT allow_negative_stock FROM m_settings))) THEN
  RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING errcode = '23514',
    detail = format('%s: %s on hand, %s requested', (SELECT code FROM m_products WHERE id = NEW.product_id),
                    v_qty - NEW.qty, -NEW.qty);
END IF;
```

That upsert locks the balance row, so two concurrent transactions on the same item queue up instead of both reading the old number. Documents insert their rows ordered by `product_id` so two documents do not deadlock each other. Only POS sales may push stock negative, through a setting or a supervisor override. Service products are skipped.

The channels meet in the same table, but at different times.

- **POS.** `post_pos_sale` writes a `pos_sale` movement right away. `void_pos_sale` reverses it with `pos_void`, instead of deleting it.
- **B2B.** Quotations and sales orders do not touch stock. Stock only leaves when `ship_delivery` writes a `delivery` movement.
- **Online store.** Checkout creates a `draft` sales order with `channel = 'webshop'`, which then enters the same flow as B2B.

`shopper_checkout` validates the customer, outlet, and products. The balance is checked at shipment, which is rejected with `INSUFFICIENT_STOCK` if there is not enough.

## 3. Pricing, one source of rules

The pricing rules live in one set of tables. `m_price_books`, `m_price_book_items`, `m_price_tiers` (tiered prices per qty), `m_promotions`, and `m_vouchers`. The price book is chosen in this order, the customer's own, then their group's, then the one marked `is_default`. On the database side.

```sql
SELECT COALESCE(c.price_book_id, g.price_book_id, (SELECT b.id FROM m_price_books b WHERE b.is_default)), c.group_id
  INTO v_book, v_group
  FROM m_customers c LEFT JOIN m_customer_groups g ON g.id = c.group_id
 WHERE c.id = p_customer_id;
```

A partial unique index makes sure there is only one default price book.

```sql
CREATE UNIQUE INDEX m_price_books_one_default_idx ON public.m_price_books (is_default) WHERE is_default;
```

## 4. An evaluator per channel

The data is one, but the calculation differs per channel.

**POS** uses `priceCart` in `supabase/functions/_shared/pricing.ts`, a pure TypeScript function that the promo simulator also uses. This is the most complete engine, covering tiers, percentage promos, fixed discounts, buy X get Y free, bundles, priority and stacking, tiered discounts, vouchers, tax, and cash rounding. Money is calculated in cents with `bigint`.

```ts
const totalSen = cashRound(addMinor(...pricedLines.map((l) => toMinor(l.total))), toMinor(ctx.cashRoundingUnit ?? 0));
```

**The online store** is calculated by the server through `shop_priced_lines`, used by `shopper_quote` (the breakdown on the checkout page) and `shopper_checkout`. The client only sends `product_id` and `qty`. Its scope is deliberately kept to what the online store needs, and the comment is in the migration.

```sql
-- ponytail: no b1g1/bundle/min-spend promos here (the till's priceCart owns those); the shop shows none either.
```

Besides that, the online store takes the single largest discount per unit, without stacking and without vouchers. The price on the product card is also recalculated in `useStorefront.ts` with the same "one best promo" principle.

**B2B** follows how sales work. `PricedLineEditor.vue` fills in the unit price from the customer's price book when a product is picked, and then sales can adjust the price and the discount. `convert_quotation` copies the quotation prices as they are into the sales order, so numbers that were already approved are not recalculated.

## 5. What the database guards at the cashier

When a transaction is posted, `post_pos_sale` re-sums the header total and then checks two money-sensitive things. The floor price (`min_price`) and the cashier's manual discount limit.

```sql
IF (v_floor IS NOT NULL AND (r.base_price * r.qty - r.line_discount) < v_floor * r.qty
    OR (cardinality(r.applied_promotion_ids) = 0 AND r.base_price * r.qty > 0
        AND r.line_discount / (r.base_price * r.qty) > v_max_discount_pct / 100))
   AND r.override_by IS NULL THEN
  RAISE EXCEPTION 'OVERRIDE_REQUIRED' USING errcode = '42501', detail = r.id::text;
END IF;
```

`override_by` cannot be set by the client. A trigger resets its value for the `authenticated` role, and the only way in is `authorize_line_override` with a supervisor PIN. Promo and voucher quotas, loyalty points, and stock movements are also processed in the same function, so if stock is short, everything is cancelled together.

## Lessons

- One stock is easier to keep when every channel writes to the same ledger and the balance is only derived by a trigger.
- Decide when each channel deducts stock. That determines when an item is considered safe for an order.
- One price table does not mean one pricing logic. The evaluators in TypeScript and SQL need to be kept in line.
- If the pricing engine is deliberately a subset, write the limits in the code.
- A reasonable next step is one evaluator run on the server for all channels, or at least a test that compares both results on the same cart.

## Read also

- [Enforcing permissions in the database with Supabase RLS](/blog/supabase-rls-permission-di-database)
- [Immutable ledger and maker-checker](/blog/buku-besar-immutable-maker-checker)
- [FEFO and stock valuation in Postgres](/blog/fefo-valuasi-stok-postgres)
