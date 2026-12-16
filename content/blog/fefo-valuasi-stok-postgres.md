---
title: "FEFO dan Valuasi Stok FIFO/Average di Postgres"
description: Cara StockDesk, sistem gudang buatan saya, mengalokasikan stok berdasarkan kedaluwarsa dan menghitung HPP FIFO sekaligus moving average langsung di database.
date: 2026-12-03
thumbnail: /blog/fefo-valuasi-stok-postgres.webp
---

StockDesk adalah sistem manajemen gudang yang saya bangun dengan React dan Supabase. Dua pertanyaan yang harus dijawabnya kedengarannya mirip, padahal beda urusan:

1. **Barang fisik mana yang diambil duluan?** Ini soal picking: FEFO (*first expired, first out*).
2. **Berapa nilai barang yang keluar dan yang tersisa?** Ini soal akuntansi: FIFO atau *average*.

Keduanya saya taruh di function Postgres. Di `src/lib/fefo.ts` dan `src/lib/valuation.ts` memang ada versi TypeScript-nya, tapi komentarnya tegas: itu salinan referensi, sumber kebenarannya SQL.

## 1. Stok hanya berubah lewat movement

Dasarnya tabel `t_stock_movements`. Setiap barang masuk, keluar, atau pindah bin adalah satu baris, dan baris itu tidak bisa diubah atau dihapus. Trigger `BEFORE INSERT` memperbarui `t_stock_balances`, yang menyimpan `qty_on_hand` dan `qty_reserved` per lokasi, SKU, batch, dan pemilik.

```sql
CHECK (qty_on_hand >= 0 AND qty_reserved >= 0 AND qty_reserved <= qty_on_hand)
```

Client tidak punya hak insert ke ledger. Semua RPC yang mengubah stok lewat `post_stock_movement()`, dan function itu sendiri dicabut hak eksekusinya dari role `authenticated`. Arah movement ditentukan dari lokasinya: hanya `to_location_id` berarti barang masuk, hanya `from_location_id` berarti keluar, dua-duanya berarti pindah internal tanpa perubahan nilai.

## 2. FEFO ada di ORDER BY

Saat pick list dibuat, `generate_pick_list()` mencari saldo yang boleh diambil untuk tiap baris order:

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

Untuk SKU yang melacak kedaluwarsa, tanggal expiry paling dekat menang. Untuk SKU lain, `CASE` menghasilkan `NULL` di semua baris sehingga urutan jatuh ke `received_at` batch, alias FIFO. Kalau masih seri, `pick_sequence` bin yang menentukan.

Filter `WHERE`-nya sama penting. `v_shelf` berasal dari setting `min_shelf_life_days`, jadi batch yang sudah kedaluwarsa atau sisa umurnya di bawah batas tidak pernah ditawarkan. Bin yang sedang dihitung saat stock opname (`is_counting`) juga dilewati.

Hasil query lalu dilahap satu per satu:

```sql
EXIT WHEN v_need <= 0;
v_take := least(v_need, b.free);
UPDATE t_stock_balances SET qty_reserved = qty_reserved + v_take, updated_at = now() WHERE id = b.id;
INSERT INTO _alloc VALUES (ol.id, ol.sku_id, b.batch_id, b.location_id, b.id, v_take);
v_need := v_need - v_take;
```

Pada tahap ini stok belum bergerak, hanya di-*reserve*. Kalau stok bebas tidak cukup, baris order teralokasi sebagian. Movement `pick` baru dicatat ketika picker mengonfirmasi, dan pengambilan yang kurang wajib disertai alasan.

## 3. Dua picker, satu stok

Tanpa lock, dua pick list yang dibuat bersamaan bisa menjanjikan unit yang sama. `FOR UPDATE` menyelesaikan itu, tapi mengunci mengikuti urutan FEFO membuka risiko deadlock. Jadi sebelum alokasi, semua saldo kandidat dikunci dulu dengan urutan yang netral:

```sql
-- Lock the candidate balances in id order first, so two pickers never deadlock on FEFO order.
PERFORM 1 FROM t_stock_balances
  WHERE warehouse_id = v_wh AND sku_id IN (SELECT sku_id FROM t_sales_order_lines WHERE order_id = ANY (p_order_ids))
  ORDER BY id FOR UPDATE;
```

Order-nya juga dikunci, dan di migrasi perbaikan keamanan pengecekan status saya pindahkan ke *setelah* lock, supaya order yang dibatalkan di sela-sela itu tidak ikut dialokasikan.

## 4. Cost layer dan average, dicatat bersamaan

Valuasi tidak mengikuti batch yang diambil picker. Ia punya struktur sendiri: `t_cost_layers` (satu layer per barang masuk, dengan `qty_remaining` dan `unit_cost`) dan `m_sku_costs` (average berjalan dan harga beli terakhir). Keduanya dikelompokkan per SKU dan pemilik, lintas gudang. Stok titipan milik client dilewati sama sekali: kuantitasnya tercatat, nilainya bukan aset perusahaan.

Saat barang masuk, layer baru dibuat dan average dihitung ulang. `v_basis` adalah total `qty_remaining` sebelum layer baru:

```sql
UPDATE m_sku_costs
   SET avg_cost = round((v_basis * avg_cost + m.qty * v_unit) / (v_basis + m.qty), 4),
       last_cost = CASE WHEN p_unit_cost IS NOT NULL THEN p_unit_cost ELSE last_cost END,
```

Kalau penerimaan belum punya harga, dipakai harga beli terakhir (atau average berjalan), dan untuk barang milik sendiri layer-nya ditandai `is_estimate`.

Saat barang keluar, layer dikonsumsi dari yang paling tua:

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

Lalu satu baris `t_cogs_entries` menyimpan `cost_fifo` **dan** `cost_average` sekaligus. Mengganti metode di setting tidak perlu menghitung ulang sejarah HPP. Kalau semua layer habis, average di-reset ke nol supaya penerimaan berikutnya mulai bersih.

## 5. Nilai stok per tanggal, dan harga yang datang belakangan

Untuk valuasi per tanggal tertentu, kuantitas dijumlahkan ulang dari ledger sampai tanggal itu. Metode average mengambil entri terakhir dari `t_avg_cost_log`. Metode FIFO beralasan bahwa kalau yang tua keluar duluan, sisa stok pasti berasal dari layer *terbaru*:

```sql
(SELECT sum(least(n.qty_in, greatest(co.qty - n.newer, 0)) * n.unit_cost)
   FROM (SELECT c.qty_in, c.unit_cost,
                COALESCE(sum(c.qty_in) OVER (ORDER BY c.received_at DESC, c.id DESC
                                             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS newer
           FROM t_cost_layers c
          WHERE c.sku_id = co.sku_id AND c.owner_id = co.owner_id AND c.received_at <= p_as_of) n) / co.qty
```

`newer` adalah jumlah unit di layer yang lebih baru. Tiap layer hanya menyumbang sebanyak sisa kuantitas yang belum "terisi".

Harga yang menyusul ditangani `revalue_receipt()`. Bagian yang masih di gudang diberi harga baru, sedangkan bagian yang sudah keluar dibukukan hari ini sebagai HPP jenis `revaluation`. Ada dua keterbatasan. Pertama, HPP average memakai selisih yang sama dengan FIFO, karena angka persisnya butuh replay penuh. Kedua, karena harga di layer ditimpa, valuasi FIFO untuk tanggal lampau ikut memakai harga baru.

Periode yang sudah dikunci aman dari semua ini: trigger `guard_period_lock` menolak movement maupun entri HPP bertanggal di dalamnya, dan receipt di periode terkunci tidak bisa direvaluasi.

## 6. Satu fixture untuk membuktikan angkanya

`supabase/tests/stock_valuation_smoke.sql` menjalankan skenario kecil yang sama dengan unit test TypeScript-nya: masuk 100 @ 10.000, masuk 50 @ 12.000, keluar 120, masuk 30 @ 11.000, keluar 40.

- HPP keluar pertama: FIFO 1.240.000, average 1.280.000.
- HPP keluar kedua: FIFO 470.000, average 433.333,34.
- Nilai sisa 20 unit: FIFO 220.000, average 216.666,67.

Karena `numeric` Postgres eksak dan pembulatannya ditentukan eksplisit (harga satuan 4 desimal, uang 2 desimal), test bisa membandingkan sampai sen terakhir.

## Pelajaran

- Pisahkan urutan pengambilan fisik (FEFO) dari urutan biaya (cost layer). Keduanya tidak harus menunjuk batch yang sama.
- Reservasi dulu, gerakkan stok belakangan. `qty_reserved` plus `CHECK` constraint menjaga stok tidak dijanjikan dua kali.
- Kalau urutan bisnis (FEFO) dipakai untuk mengunci baris, kunci dulu dalam urutan tetap seperti `id` untuk menghindari deadlock.
- Simpan HPP FIFO dan average saat transaksi terjadi, jangan direkonstruksi saat laporan dibuka.
- Tulis keterbatasan di komentar kode. Valuasi per tanggal masih me-replay ledger tiap dipanggil; kalau riwayatnya sudah besar, tabel snapshot nilai stok adalah jalan keluarnya.

## Baca juga

- [Omnichannel: satu katalog, satu stok](/blog/omnichannel-satu-stok-satu-harga)
- [Menegakkan permission di database dengan Supabase RLS](/blog/supabase-rls-permission-di-database)
- [Buku besar immutable dan maker-checker](/blog/buku-besar-immutable-maker-checker)
