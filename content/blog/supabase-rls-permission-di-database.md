---
title: "Supabase RLS, Menegakkan Permission di Database, Bukan Cuma di UI"
description: Cara saya memindahkan aturan akses WorkDesk (cuti, lembur, payroll) ke Row Level Security dan trigger Postgres, lengkap dengan smoke test SQL.
date: 2026-12-01
thumbnail: /blog/supabase-rls-permission-di-database.webp
---

WorkDesk adalah aplikasi laporan harian dan HRIS untuk tim kecil, yaitu karyawan menulis laporan kerja, absen, mengajukan cuti atau lembur, lalu Manager atau Admin menyetujuinya. Ada juga payroll bulanan dengan slip gaji. Artinya, ada data yang tidak boleh bocor (gaji orang lain) dan aksi yang tidak boleh dicurangi (menyetujui pengajuan sendiri).

Frontend-nya React yang memanggil Supabase langsung dari browser. Di sinilah jebakannya. `VITE_SUPABASE_URL` dan *publishable key* itu memang publik. Siapa pun yang membuka DevTools bisa menyalinnya dan memanggil REST API Supabase tanpa lewat UI saya. Jadi menyembunyikan tombol "Setujui" untuk karyawan biasa sama sekali bukan pengaman.

Prinsip yang saya pegang di proyek ini, dan saya tulis juga di `GUIDELINE.md`. **aturan data tinggal di database**. UI hanya menyembunyikan aksi yang toh akan ditolak database.

## 1. Pola policy, milik sendiri vs approver

Hampir semua tabel pengajuan memakai pola yang sama. Karyawan boleh membuat dan mengubah baris miliknya sendiri, tapi hanya selama statusnya masih `Pending` atau `Rejected`. Manager dan Admin boleh mengubah baris milik **orang lain**. Contohnya policy insert untuk cuti.

```sql
CREATE POLICY leave_insert ON public.t_leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'Pending');
```

Dua syarat sekaligus. Tidak bisa mengajukan atas nama orang lain, dan tidak bisa langsung insert dengan status `Approved`. Untuk lembur, syaratnya lebih ketat lagi. `approved_by IS NULL` dan `rejection_note IS NULL` juga wajib saat insert.

Policy update-nya memisahkan dua jalur.

```sql
CREATE POLICY leave_update ON public.t_leave_requests
  FOR UPDATE TO authenticated
  USING (
    (user_id = auth.uid() AND status IN ('Pending', 'Rejected'))
    OR (user_id <> auth.uid() AND <user adalah Admin/Manager>)
  )
  WITH CHECK (
    (user_id = auth.uid() AND status = 'Pending')
    OR (user_id <> auth.uid()
        AND (approved_by IS NULL OR approved_by = auth.uid())
        AND <user adalah Admin/Manager>)
  );
```

Kuncinya ada di `user_id <> auth.uid()` pada jalur approver. Seorang Admin yang mengajukan cuti tetap tidak bisa menyetujui cutinya sendiri, karena untuk baris miliknya dia hanya masuk jalur pertama, dan jalur itu cuma mengizinkan status `Pending`. `approved_by = auth.uid()` juga mencegah approver mengisi nama orang lain sebagai penyetuju.

## 2. Helper function supaya policy tetap terbaca

Kalau setiap policy menulis ulang join `profiles` ke `m_roles`, migrasi cepat jadi berantakan. Jadi pengecekan yang sering dipakai saya bungkus jadi function SQL kecil.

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

`SECURITY DEFINER` membuat function berjalan dengan hak pemiliknya, sehingga bisa membaca `profiles` tanpa terhalang RLS tabel itu sendiri (dan tanpa risiko policy saling memanggil secara rekursif). Pasangannya wajib. `SET search_path`, supaya orang tidak bisa menyelipkan tabel palsu bernama `profiles` di schema lain.

Selain itu ada `has_permission(feature, action)` yang membaca matriks izin per role (`t_role_permissions`) dan override per user (`t_user_access_override`), dengan override menang. Policy jadi pendek.

```sql
CREATE POLICY attendance_update ON public.t_attendance
  FOR UPDATE TO authenticated
  USING (has_permission('attendance', 'update') AND NOT period_is_locked(date))
  WITH CHECK (has_permission('attendance', 'update') AND NOT period_is_locked(date));
```

Slip gaji memakai kombinasi keduanya, yaitu petugas payroll bisa membaca semua baris, karyawan hanya baris miliknya, dan itu pun hanya setelah run payroll berstatus `Finalized`. Petugas payroll juga tidak bisa mengubah gajinya sendiri (`profile_id <> auth.uid()` di `t_employee_rates`).

## 3. Trigger untuk aturan yang tidak bisa dibilang RLS

RLS bekerja per baris, bukan per kolom. Policy di atas mengizinkan Manager meng-update cuti orang lain, tapi tidak mencegahnya sekalian mengubah tanggal atau jam lemburnya. Untuk itu saya pakai trigger `BEFORE UPDATE`.

```sql
IF auth.role() <> 'service_role' AND auth.uid() <> OLD.user_id
   AND (to_jsonb(NEW) - ARRAY['status','approved_by','rejection_note','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','approved_by','rejection_note','updated_at']) THEN
  RAISE EXCEPTION 'Approvers can only change the status and rejection note';
END IF;
```

Trik `to_jsonb(row) - ARRAY[...]` membandingkan semua kolom kecuali yang memang boleh diubah approver. Kalau besok tabelnya bertambah kolom, kolom baru otomatis ikut terlindungi.

Aturan lain yang hidup di trigger. Periode yang sudah dikunci admin tidak bisa diubah (`period_is_locked`), dan perubahan role dicek berdasarkan peringkat. Seseorang tidak bisa mengganti role-nya sendiri, hanya bisa mengubah role orang yang peringkatnya di bawahnya, dan tidak bisa memberi role setara atau di atas dirinya.

## 4. Frontend tetap simpel

Karena semua aturan ada di database, kode frontend tidak perlu mengulang logikanya. Fungsi approve cuti hanya update biasa.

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

Satu hal yang sempat bikin bingung. Kalau baris tidak lolos `USING`, Postgres **tidak** melempar error. Update-nya sukses dengan 0 baris. Karena itu saya minta `count: "exact"` dan menganggap `count === 0` sebagai penolakan, supaya user tidak melihat toast "berhasil" padahal tidak ada yang berubah.

Di sisi UI, `resolvePermissions()` menggabungkan izin role dan override dengan aturan yang sama seperti `has_permission`, lalu router membungkus halaman dengan `guarded("attendance", ...)`. Itu murni kenyamanan. Menyembunyikan menu dan tombol yang pasti ditolak.

## 5. Membuktikannya dengan smoke test SQL

Aturan keamanan yang tidak dites cepat atau lambat akan rusak diam-diam. Di `supabase/tests/` ada beberapa file smoke test (`security_smoke.sql`, `payroll_smoke.sql`, `board_smoke.sql`, dan lainnya). Script `scratch_db.sh` menyalakan Postgres Supabase sekali pakai di Docker, menerapkan semua migrasi, lalu mengganti `auth.uid()` agar membaca setting `test.uid`. Dengan begitu satu test bisa "login" sebagai user mana pun.

```sql
SET LOCAL ROLE authenticated;
PERFORM set_config('test.uid', '<uuid admin>', true);
BEGIN
  UPDATE t_overtime_business_trips
     SET status = 'Approved', approved_by = '<uuid admin>'
   WHERE id = 9001; -- lembur milik admin itu sendiri
  RAISE EXCEPTION 'FAIL 5: an admin approved their own overtime';
EXCEPTION WHEN insufficient_privilege THEN
  NULL; -- memang harus ditolak
END;
```

Setiap kasus ditulis sebagai serangan, yaitu karyawan mengubah laporan orang lain, check-in mundur tanggal, approver mengubah jam lembur, petugas payroll menaikkan gajinya sendiri. Kalau database menerimanya, test gagal dengan pesan `FAIL` yang jelas.

Hardening juga berlanjut di migrasi terpisah. Misalnya `security_hardening_sync.sql` memutar ulang perbaikan policy untuk database yang sudah berjalan, dan `log_client_error` (bisa dipanggil tanpa login untuk mencatat gagal login) diberi batas 20 baris per menit agar tidak bisa dipakai membanjiri tabel.

## Pelajaran

- Kunci publik Supabase berarti API publik. Anggap setiap tabel bisa dipanggil langsung, lalu tulis policy-nya dari situ.
- RLS untuk "baris mana", trigger untuk "kolom mana" dan transisi status.
- Helper `SECURITY DEFINER` membuat policy pendek, asal selalu disertai `SET search_path`.
- Update yang ditolak RLS mengembalikan 0 baris, bukan error. Cek `count` di frontend.
- Tulis test sebagai percobaan pembobolan, bukan sekadar "fitur jalan".

Hasilnya, frontend WorkDesk bisa tetap tipis, yaitu hook data hanya memanggil `supabase.from(...)`, dan kalau ada bug UI yang memunculkan tombol yang salah, database tetap jadi penjaga terakhir.

## Baca juga

- [Buku besar immutable dan maker-checker](/blog/buku-besar-immutable-maker-checker)
- [FEFO dan valuasi stok di Postgres](/blog/fefo-valuasi-stok-postgres)
- [Omnichannel, satu katalog, satu stok](/blog/omnichannel-satu-stok-satu-harga)
