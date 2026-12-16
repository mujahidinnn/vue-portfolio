---
title: "Buku Besar yang Tidak Bisa Diedit, Immutable Ledger dan Maker-Checker di Postgres"
description: Cara saya menegakkan jurnal yang tidak bisa diubah, debit = kredit, persetujuan dua orang, dan tutup buku langsung di database Supabase.
date: 2026-12-01
thumbnail: /blog/buku-besar-immutable-maker-checker.webp
---

Di FinDesk, modul akuntansi yang saya bangun dengan Vue dan Supabase, semua dokumen (faktur, tagihan, pembayaran, penyusutan) bermuara ke satu buku besar. Kalau buku besar itu bisa diubah diam-diam, laporan keuangan tidak bisa dipercaya lagi. Neraca yang "seimbang" setelah seseorang mengedit jurnal lama itu bukan pembukuan, itu kosmetik.

Aturan yang saya pegang sederhana. **jurnal yang sudah diposting tidak pernah diedit atau dihapus**. Kesalahan dikoreksi dengan jurnal balik (reversal). Tantangannya. Aturan itu harus berlaku di database, bukan cuma di UI. Supabase membuka tabel langsung lewat API, jadi tombol "Edit" yang disembunyikan tidak melindungi apa pun.

## Status jurnal dan satu jalur posting

Setiap jurnal punya status `draft → submitted → posted → reversed`. Baris jurnal juga dijaga di level kolom.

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

Satu baris hanya boleh berisi debit **atau** kredit, tidak dua-duanya, dan tidak boleh negatif.

Yang lebih penting. Semua posting di aplikasi lewat **satu fungsi**, `gl_post_journal`. Faktur, pembayaran, penyusutan, sampai jurnal penutup tahun memanggil fungsi yang sama (langsung atau lewat `gl_create`). Jadi validasi cukup ditulis sekali.

```sql
CREATE FUNCTION public.journal_check(p_id bigint, p_manual boolean) RETURNS numeric AS $$
BEGIN
  SELECT COALESCE(sum(debit), 0), COALESCE(sum(credit), 0),
         count(*) FILTER (WHERE debit > 0 OR credit > 0)
    INTO v_debit, v_credit, v_count FROM t_journal_lines WHERE journal_id = p_id;
  IF v_count < 2 OR v_debit = 0 THEN RAISE EXCEPTION 'JOURNAL_EMPTY'; END IF;
  IF v_debit <> v_credit THEN RAISE EXCEPTION 'JOURNAL_UNBALANCED'; END IF;
  -- akun harus postable & aktif; jurnal manual tidak boleh menyentuh akun kontrol
  RETURN v_debit;
END $$;
```

Setelah lolos, `gl_post_journal` mengunci baris dengan `SELECT ... FOR UPDATE`, mencari periode lewat `posting_period(tanggal)`, memberi nomor dokumen, lalu mengubah status ke `posted`. Klien tidak pernah menentukan nomor, total, atau status. Hak `INSERT`/`UPDATE` untuk role `authenticated` dicabut dan hanya diberikan untuk kolom draft.

```sql
REVOKE INSERT, UPDATE ON public.t_journals FROM authenticated;
GRANT INSERT (journal_date, kind, memo, reference) ON public.t_journals TO authenticated;
GRANT UPDATE (journal_date, kind, memo, reference) ON public.t_journals TO authenticated;
```

## Mengunci jurnal yang sudah diposting dengan trigger

RLS sudah membatasi update/delete hanya untuk jurnal `draft`. Tapi RLS tidak berlaku untuk fungsi `SECURITY DEFINER`, dan banyak RPC saya memakai itu. Supaya aturan imutabilitas tetap berlaku bahkan untuk kode saya sendiri, saya pakai trigger `BEFORE UPDATE OR DELETE`.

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

Trik `to_jsonb(NEW) - ARRAY[...] = to_jsonb(OLD) - ARRAY[...]` adalah bagian favorit saya. Satu-satunya perubahan yang diizinkan pada jurnal terposting adalah `posted → reversed` dengan `reversed_by` terisi, dan **semua kolom lain harus identik**. Saya tidak perlu mendaftar kolom satu per satu, jadi kolom yang ditambahkan nanti otomatis ikut terkunci.

Baris jurnal punya trigger serupa (`guard_journal_line`), yaitu insert, update, atau delete ditolak kalau jurnal induknya bukan `draft`.

## Koreksi lewat jurnal balik

Karena tidak bisa diedit, koreksi dilakukan dengan `gl_reverse`, yaitu buat jurnal baru berjenis `reversal` dengan debit dan kredit ditukar, posting lewat jalur yang sama, lalu tandai jurnal asal.

```sql
INSERT INTO t_journals (kind, journal_date, memo, reference, source_type, source_id, reversal_of)
VALUES ('reversal', v_date, COALESCE(p_memo, 'Pembalik ' || j.doc_no), j.doc_no, j.source_type, j.source_id, j.id)
RETURNING id INTO v_new;

INSERT INTO t_journal_lines (journal_id, line_no, account_id, debit, credit, ...)
SELECT v_new, line_no, account_id, credit, debit, ...   -- debit <-> kredit
  FROM t_journal_lines WHERE journal_id = p_id;

PERFORM gl_post_journal(v_new);
UPDATE t_journals SET status = 'reversed', reversed_by = v_new WHERE id = p_id;
```

Ada detail tanggal. Kalau periode jurnal asal masih terbuka, jurnal balik memakai tanggal yang sama. Kalau sudah ditutup, tanggalnya jatuh ke hari ini, dan tanggal balik tidak boleh lebih awal dari jurnal asal (`REVERSAL_BEFORE_ORIGINAL`). Dari UI, `reverse_journal` hanya mengizinkan jurnal manual; jurnal dari faktur atau pembayaran dibatalkan lewat dokumennya sendiri (`JOURNAL_FROM_SUBLEDGER`).

## Maker-checker, pembuat tidak boleh menyetujui sendiri

Jurnal manual diajukan dengan `submit_journal`. Fungsi ini menjalankan `journal_check` dan mengecek periode lebih dulu, supaya penyetuju tidak menerima jurnal yang pasti gagal. Kalau setting `require_journal_approval` mati, jurnal langsung diposting. Kalau hidup, statusnya jadi `submitted` dan pengguna yang berhak menerima notifikasi.

Keputusan ada di `decide_journal`.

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

`created_by` diisi default `auth.uid()`, dan policy insert mewajibkan `created_by = auth.uid()`, jadi pembuat tidak bisa memalsukan namanya. Penolakan wajib menyertakan alasan, dan jurnal kembali ke `draft` untuk diperbaiki pembuatnya. Pola yang sama dipakai untuk tagihan, pembayaran di atas ambang, dan klaim biaya.

## Tutup buku periode

`posting_period` adalah gerbang terakhir. Setiap posting mencari periode yang memuat tanggal jurnal, lalu menolak kalau periode atau tahun bukunya sudah ditutup (`PERIOD_CLOSED`), atau kalau periodenya belum dibuat (`PERIOD_MISSING`). Hanya jurnal penutup tahun yang boleh lewat dengan `p_allow_closed`.

Menutup periode dengan `close_period` punya dua syarat. Semua bulan sebelumnya harus sudah ditutup (`PERIOD_PREVIOUS_OPEN`), dan checklist akhir bulan tidak boleh punya item yang memblokir. Item yang memblokir adalah dokumen yang masih menunggu persetujuan. Item lain seperti penyusutan yang belum dijalankan atau transaksi bank yang belum direkonsiliasi hanya tampil sebagai pengingat. Membuka kembali periode (`reopen_period`) butuh izin yang lebih tinggi, dan ditolak kalau tahun bukunya sudah ditutup.

## Hasilnya

Semua aturan di atas punya smoke test SQL di `supabase/tests/`, yaitu jurnal tidak seimbang harus gagal dengan `JOURNAL_UNBALANCED`, update/delete jurnal terposting harus gagal dengan `insufficient_privilege`, persetujuan oleh pembuat sendiri harus ditolak, dan posting ke bulan yang sudah ditutup harus kena `PERIOD_CLOSED`.

Pelajaran terbesar buat saya.

- **Satu jalur posting** membuat validasi cukup ditulis sekali, dan tidak ada dokumen yang bisa menyelinap ke buku besar lewat jalan lain.
- **RLS saja tidak cukup** kalau ada fungsi `SECURITY DEFINER`. Trigger adalah garis pertahanan yang tetap berlaku untuk kode saya sendiri.
- **UI hanya menyembunyikan tombol yang memang akan ditolak database.** Kalau logika bisnis cuma ada di frontend, itu saran, bukan aturan.

Demo publiknya bisa dicoba di [findesk.mujahidin.my.id](https://findesk.mujahidin.my.id).

## Baca juga

- [FEFO dan valuasi stok di Postgres](/blog/fefo-valuasi-stok-postgres)
- [Omnichannel, satu katalog, satu stok](/blog/omnichannel-satu-stok-satu-harga)
- [Menegakkan permission di database dengan Supabase RLS](/blog/supabase-rls-permission-di-database)
