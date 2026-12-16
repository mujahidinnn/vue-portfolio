---
title: "Cara Menulis Prompt untuk AI seperti Engineer"
description: Memberi konteks, batasan, dan kriteria selesai supaya jawaban AI bisa langsung diuji.
date: 2026-12-16
thumbnail: /blog/cara-menulis-prompt-untuk-coding.webp
draft: true
---

Prompt yang baik mirip tiket kerja yang baik: orang lain bisa mengerjakannya tanpa bertanya ulang.

## 1. Empat hal yang perlu ada

- **Tujuan:** apa yang ingin dicapai dan untuk apa.
- **Konteks:** stack, file terkait, pesan error lengkap.
- **Batasan:** apa yang tidak boleh diubah, dependensi yang boleh dipakai.
- **Selesai jika:** cara memeriksa bahwa hasilnya benar.

## 2. Contoh

Kurang jelas:

```text
tabel saya lemot, tolong perbaiki
```

Lebih jelas:

```text
Tabel di src/pages/Laporan.tsx (React, TanStack Table) menampilkan 5.000 baris
dan membeku sekitar 3 detik saat kolom diurutkan.
Jangan ganti library tabelnya dan jangan ubah bentuk respons API.
Cari penyebabnya dulu dan jelaskan sebelum mengubah kode.
Selesai jika pengurutan terasa instan dan test yang ada tetap lolos.
```

## 3. Kebiasaan yang membantu

- Untuk pekerjaan besar, minta rencana dulu, baru implementasi.
- Beri contoh kode dari proyek agar gayanya diikuti.
- Satu percakapan untuk satu pekerjaan.
- Simpan aturan yang berulang di file instruksi proyek, misalnya `CLAUDE.md`.

## 4. Tetap periksa

Baca diff-nya, jalankan test, dan cek nama fungsi atau paket yang belum dikenal di dokumentasi resmi. Jangan tempelkan kata sandi, token, atau data pribadi ke dalam prompt.
