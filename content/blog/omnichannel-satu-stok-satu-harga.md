---
title: "Omnichannel: Satu Katalog, Satu Stok, dan Seberapa \"Satu\" Harganya"
description: Cara Sopi menyatukan toko online, kasir, dan penjualan B2B lewat ledger stok dan price book di Postgres, plus bagian yang ternyata belum sepenuhnya satu.
date: 2026-12-03
thumbnail: /blog/omnichannel-satu-stok-satu-harga.webp
---

Sopi adalah sistem penjualan untuk retail multi-outlet: toko online, kasir (POS) di outlet, dan tim sales B2B. Targetnya satu katalog, satu hitungan stok, satu logika harga, dan satu basis pelanggan. Tanpa itu, promo berlaku di satu channel tapi tidak di channel lain, dan stok baru cocok setelah direkonsiliasi manual.

Stack-nya Vue 3, Pinia, TanStack Query, dan Supabase. Soal akses data saya pakai pendekatan yang sama seperti di [artikel RLS](/blog/supabase-rls-permission-di-database), jadi di sini saya fokus ke stok dan harga, berdasarkan apa yang benar-benar dikerjakan migrasi dan kodenya.

## 1. Satu katalog

Semua channel menunjuk ke `m_products` yang sama. Satuan alternatif ada di `m_product_units` (dengan `factor`), barcode di `m_product_barcodes`, dan pengaturan per outlet seperti `is_sellable` atau `min_stock` di `m_product_outlets`. Tidak ada tabel "produk online" terpisah. Baris POS, quotation, sales order, dan pergerakan stok semuanya memakai `product_id`.

## 2. Satu stok: ledger, bukan angka yang diedit

Stok disimpan sebagai ledger bertanda di `t_stock_movements`: penerimaan positif, penjualan negatif. Arah tiap jenis dikunci constraint:

```sql
CHECK (CASE WHEN movement_type IN ('opening', 'receipt', 'pos_void', 'return_in', 'transfer_in') THEN qty > 0
            WHEN movement_type IN ('pos_sale', 'delivery', 'transfer_out') THEN qty < 0
            ELSE qty <> 0 END)
```

Baris ledger tidak bisa di-update atau dihapus (trigger `guard_posted_immutable`). Saldo per outlet di `t_stock_levels` hanya ditulis oleh trigger `apply_stock_movement`, dan klien tidak bisa menulis keduanya. Ini potongan intinya:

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

Upsert itu mengunci baris saldo, jadi dua transaksi bersamaan atas barang yang sama akan antre, bukan sama-sama membaca angka lama. Dokumen memasukkan baris berurutan menurut `product_id` supaya dua dokumen tidak saling deadlock. Hanya penjualan POS yang boleh membuat stok minus, lewat setting atau override supervisor. Produk jasa dilewati.

Channel bertemu di tabel yang sama, tapi waktunya berbeda:

- **POS**: `post_pos_sale` langsung menulis movement `pos_sale`. `void_pos_sale` mengembalikannya dengan `pos_void`, bukan menghapus.
- **B2B**: quotation dan sales order tidak menyentuh stok. Stok baru keluar saat `ship_delivery` menulis movement `delivery`.
- **Toko online**: checkout membuat sales order `draft` dengan `channel = 'webshop'`, lalu masuk alur yang sama dengan B2B.

Konsekuensinya perlu jujur disebut: tidak ada reservasi stok. `shopper_checkout` memvalidasi pelanggan, outlet, dan produk, tapi tidak memeriksa saldo. Barang yang sudah dipesan online masih bisa terjual di kasir, dan kekurangannya baru ketahuan saat pengiriman ditolak `INSUFFICIENT_STOCK`.

## 3. Harga: satu sumber aturan

Aturan harga tersimpan di satu set tabel: `m_price_books`, `m_price_book_items`, `m_price_tiers` (harga bertingkat per qty), `m_promotions`, dan `m_vouchers`. Price book dipilih dengan urutan: milik pelanggan, lalu milik grupnya, lalu yang `is_default`. Di sisi database:

```sql
SELECT COALESCE(c.price_book_id, g.price_book_id, (SELECT b.id FROM m_price_books b WHERE b.is_default)), c.group_id
  INTO v_book, v_group
  FROM m_customers c LEFT JOIN m_customer_groups g ON g.id = c.group_id
 WHERE c.id = p_customer_id;
```

Index unik parsial memastikan hanya ada satu price book default:

```sql
CREATE UNIQUE INDEX m_price_books_one_default_idx ON public.m_price_books (is_default) WHERE is_default;
```

## 4. Tapi evaluatornya tidak cuma satu

Datanya satu, yang menghitung berbeda per channel.

**POS** memakai `priceCart` di `supabase/functions/_shared/pricing.ts`, fungsi TypeScript murni yang juga dipakai simulator promo. Ini mesin paling lengkap: tier, promo persen, potongan tetap, beli X gratis Y, bundle, prioritas dan stacking, diskon bertingkat, voucher, pajak, dan pembulatan tunai. Uang dihitung dalam sen dengan `bigint`.

```ts
const totalSen = cashRound(addMinor(...pricedLines.map((l) => toMinor(l.total))), toMinor(ctx.cashRoundingUnit ?? 0));
```

**Toko online** dihitung server lewat `shop_priced_lines`, dipakai oleh `shopper_quote` (rincian di halaman checkout) dan `shopper_checkout`. Klien hanya mengirim `product_id` dan `qty`. Cakupannya sengaja lebih sempit, dan komentarnya ada di migrasi:

```sql
-- ponytail: no b1g1/bundle/min-spend promos here (the till's priceCart owns those); the shop shows none either.
```

Selain itu, toko online mengambil satu diskon terbesar per unit, tanpa stacking dan voucher. Harga di kartu produk juga dihitung lagi di `useStorefront.ts` dengan prinsip "satu promo terbaik" yang sama.

**B2B** paling sederhana: `PricedLineEditor.vue` mengisi harga satuan dari price book pelanggan saat produk dipilih, lalu harga dan diskonnya masih bisa diketik sales. Tier dan promo tidak dievaluasi otomatis di editor ini. `convert_quotation` menyalin harga quotation apa adanya ke sales order, jadi angka yang sudah disetujui tidak dihitung ulang.

## 5. Apa yang dijaga database di kasir

Saat transaksi diposting, `post_pos_sale` menjumlahkan ulang total header lalu memeriksa dua hal yang sensitif soal uang: harga lantai (`min_price`) dan batas diskon manual kasir.

```sql
IF (v_floor IS NOT NULL AND (r.base_price * r.qty - r.line_discount) < v_floor * r.qty
    OR (cardinality(r.applied_promotion_ids) = 0 AND r.base_price * r.qty > 0
        AND r.line_discount / (r.base_price * r.qty) > v_max_discount_pct / 100))
   AND r.override_by IS NULL THEN
  RAISE EXCEPTION 'OVERRIDE_REQUIRED' USING errcode = '42501', detail = r.id::text;
END IF;
```

`override_by` tidak bisa diisi klien: trigger mereset nilainya untuk role `authenticated`, dan satu-satunya jalan adalah `authorize_line_override` dengan PIN supervisor. Kuota promo dan voucher, poin loyalti, dan pergerakan stok juga diproses di fungsi yang sama, sehingga kalau stoknya kurang, semuanya ikut batal.

## Pelajaran

- Satu stok lebih mudah dijaga kalau semua channel menulis ke ledger yang sama, dan saldo hanya diturunkan oleh trigger.
- Tentukan kapan tiap channel memotong stok. Tanpa reservasi, pesanan online belum mengamankan barang.
- Satu tabel harga belum berarti satu logika harga. Evaluator di TypeScript dan SQL bisa berbeda diam-diam.
- Kalau mesin harga sengaja dibuat subset, tulis batasannya di kode.
- Langkah berikutnya yang masuk akal: satu evaluator yang dijalankan di server untuk semua channel, atau minimal test yang membandingkan hasil keduanya pada keranjang yang sama.

## Baca juga

- [Menegakkan permission di database dengan Supabase RLS](/blog/supabase-rls-permission-di-database)
- [Buku besar immutable dan maker-checker](/blog/buku-besar-immutable-maker-checker)
- [FEFO dan valuasi stok di Postgres](/blog/fefo-valuasi-stok-postgres)
