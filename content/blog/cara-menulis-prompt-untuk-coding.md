---
title: "Cara Menulis Prompt untuk AI seperti Engineer"
description: Memberi konteks, batasan, dan kriteria selesai supaya jawaban AI bisa langsung diuji.
date: 2026-12-16
thumbnail: /blog/cara-menulis-prompt-untuk-coding.webp
---
Di tutorial ini kamu akan belajar menyusun prompt untuk asisten AI coding sehingga jawabannya sesuai dengan proyekmu dan bisa langsung diuji. Kuncinya bukan kalimat ajaib. Prompt yang baik mirip tiket kerja yang baik: orang yang belum pernah melihat proyekmu bisa mengerjakannya tanpa bertanya ulang.

AI hanya tahu apa yang ada di dalam percakapan dan file yang bisa ia baca. Setiap hal yang tidak kamu sebutkan akan ditebak, dan tebakan itulah yang biasanya membuat hasilnya meleset.

## Prasyarat

- Akses ke asisten AI, baik berupa chat, ekstensi editor, maupun agent di terminal.
- Proyek dengan Git, supaya perubahan bisa diperiksa dan dibatalkan.
- Satu pekerjaan nyata: bug, fitur kecil, atau refactor.

## Persiapan: titik aman dan pemeriksaan

```bash
git status
git switch -c coba/bantuan-ai
npm test
```

Mulai dari working tree yang bersih di branch terpisah, sehingga `git diff` hanya menampilkan perubahan dari pekerjaan ini. Catat juga perintah yang dipakai untuk memeriksa hasil, misalnya test, typecheck, atau build. Perintah itu nanti masuk ke prompt.

## Langkah 1: Tulis tujuan dan alasannya

```text
Kurang: Buatkan fungsi export CSV.

Lebih jelas: Tambahkan export CSV pada halaman laporan. File-nya akan dibuka
staf keuangan di spreadsheet untuk dicocokkan dengan mutasi bank.
```

Alasan membantu AI mengambil keputusan yang tidak kamu sebutkan. Dari kalimat kedua, ia bisa menyimpulkan bahwa angka harus tetap terbaca sebagai angka dan format tanggal harus konsisten. Tanpa itu, ia hanya tahu bahwa kamu ingin sebuah file.

## Langkah 2: Beri konteks yang spesifik

```text
Stack: React 19, TypeScript, Vite, TanStack Table.
File terkait: src/pages/Laporan.tsx dan src/lib/format.ts.
Data berasal dari hook useLaporan, bentuknya: { tanggal: string; nominal: number; catatan: string }[]
```

Sebutkan versi library utama, lokasi file, dan bentuk datanya. Versi penting karena API antar versi mayor bisa berbeda. Kalau alatnya bisa membaca repositori, cukup tunjuk file-nya. Kalau hanya chat, tempelkan bagian kode yang relevan, bukan seluruh proyek. Terlalu banyak konteks yang tidak berkaitan membuat hal pentingnya tenggelam.

## Langkah 3: Sertakan bukti, bukan ringkasan

Untuk bug, tempelkan pesan error utuh beserta langkah reproduksinya:

```text
Langkah: buka /laporan, pilih rentang tanggal kosong, klik "Export".
Diharapkan: muncul pesan "tidak ada data".
Yang terjadi: halaman putih. Di console:
TypeError: Cannot read properties of undefined (reading 'tanggal')
    at buatCsv (csv.ts:12:31)
```

Kalimat "export-nya error" membuka puluhan kemungkinan. Stack trace dan langkah reproduksi mempersempitnya menjadi beberapa baris kode. Sebutkan juga apa yang sudah kamu coba, agar saran yang sama tidak diulang.

## Langkah 4: Tetapkan batasan

```text
- Jangan tambah dependensi baru.
- Jangan ubah bentuk respons API.
- Ubah hanya file yang perlu untuk fitur ini.
- Ikuti cara penanganan error yang sudah ada di src/lib.
```

Tanpa batasan, AI bisa saja memasang library, merapikan file yang tidak kamu minta, atau mengganti pola yang sudah disepakati tim. Jika sebuah batasan punya alasan, tuliskan juga, misalnya "jangan ubah respons API karena dipakai aplikasi lain". Alasan membuat batasan diterapkan dengan tepat pada kasus yang tidak kamu pikirkan.

Sebutkan hal yang kamu inginkan, bukan hanya yang dilarang. "Tulis fungsi terpisah di src/lib/csv.ts" lebih mudah diikuti daripada "jangan berantakan".

## Langkah 5: Definisikan kriteria selesai

```text
Selesai jika:
- Kolom berurutan: tanggal, nominal, catatan.
- Catatan yang berisi koma, tanda kutip, atau baris baru tetap dalam satu sel.
- Data kosong menghasilkan file berisi header saja.
- npm run typecheck dan npm test lolos.
```

Kriteria yang bisa diperiksa mengubah "kelihatannya benar" menjadi "terbukti benar". Contoh masukan dan keluaran lebih kuat lagi:

```ts
buatCsv([{ tanggal: "2026-01-05", nominal: 15000, catatan: 'kopi, "susu"' }]);
// hasil yang diharapkan:
// tanggal,nominal,catatan
// 2026-01-05,15000,"kopi, ""susu"""
```

Satu contoh seperti ini menjelaskan aturan escape tanpa paragraf panjang, dan bisa langsung dijadikan test.

## Langkah 6: Minta rencana sebelum kode

Untuk pekerjaan yang menyentuh banyak file, pisahkan menjadi dua tahap:

```text
Baca file terkait dulu. Jangan ubah kode.
Jelaskan penyebab yang kamu temukan, file yang akan diubah, dan urutan
langkahnya. Jika ada informasi yang kurang, tanyakan.
```

Mengoreksi rencana jauh lebih murah daripada mengoreksi ratusan baris kode. Setelah rencananya masuk akal, minta implementasi satu langkah demi satu langkah. Kalimat "jika kurang, tanyakan" memberi ruang untuk bertanya alih-alih menebak.

## Versi final: template lengkap

Simpan template ini dan isi sesuai pekerjaan:

```text
TUJUAN
Tambahkan export CSV pada halaman laporan untuk dicocokkan staf keuangan
dengan mutasi bank.

KONTEKS
React 19, TypeScript, Vite. File: src/pages/Laporan.tsx, src/lib/format.ts.
Data dari useLaporan: { tanggal: string; nominal: number; catatan: string }[]

BATASAN
Tanpa dependensi baru. Jangan ubah respons API.
Logika CSV di src/lib/csv.ts.

SELESAI JIKA
- Kolom: tanggal, nominal, catatan.
- Koma, kutip, dan baris baru pada catatan ter-escape.
- Ada test untuk data kosong dan karakter khusus.
- npm run typecheck dan npm test lolos.

CARA KERJA
Sampaikan rencana singkat dulu dan tunggu persetujuan.
```

Tidak semua pekerjaan butuh semua bagian. Mengganti nama variabel cukup satu kalimat. Makin besar risiko dan makin banyak keputusan yang terlibat, makin lengkap prompt-nya.

## Simpan aturan yang berulang

Jika kamu mengetik batasan yang sama berkali-kali, pindahkan ke file instruksi proyek. Claude Code membaca `CLAUDE.md`, dan alat lain punya mekanisme serupa.

```markdown
# Aturan proyek
- Package manager: npm.
- Sebelum selesai: npm run typecheck && npm test.
- Jangan menambah dependensi tanpa bertanya.
- Komponen di src/components, logika murni di src/lib.
```

Jaga agar tetap pendek dan konkret. Aturan yang bisa dipaksakan oleh alat, seperti format kode, lebih baik diserahkan ke formatter atau linter.

## Periksa hasilnya

```bash
git diff --stat
git diff
npm run typecheck
npm test
```

`--stat` menunjukkan file apa saja yang berubah, sehingga perubahan di luar lingkup langsung terlihat. Lalu baca diff-nya. Periksa apakah test benar-benar menguji perilaku, atau malah dilonggarkan agar lolos. Cek nama paket dan fungsi yang belum kamu kenal di dokumentasi resmi sebelum dipasang. Jangan tempelkan kata sandi, token, atau data pribadi ke dalam prompt.

## Masalah yang sering muncul

**Jawabannya terlalu umum.** Konteksnya kurang. Tambahkan file, versi, dan pesan error.

**Mengubah terlalu banyak.** Tulis lingkupnya: file mana yang boleh diubah dan apa yang harus dibiarkan.

**Memakai API yang tidak ada.** Sebutkan versi library, tempelkan potongan dokumentasinya, dan biarkan typecheck memverifikasi.

**Berputar di perbaikan yang sama.** Mulai percakapan baru. Ringkas apa yang sudah diketahui, apa yang sudah dicoba, dan hasilnya.

**Hanya menambal gejala.** Minta penjelasan akar masalah dan test yang gagal sebelum perbaikan.

## Ringkasan

Tulis tujuan beserta alasannya, beri konteks dan bukti, tetapkan batasan, lalu definisikan selesai dengan sesuatu yang bisa dijalankan. Untuk pekerjaan besar minta rencana dulu, dan selalu baca diff-nya. Keterampilan ini juga membuat tiket dan deskripsi pull request-mu lebih jelas bagi sesama manusia.

## Referensi

- [Anthropic: Prompt engineering overview](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview)
- [Claude Code: Memory dan CLAUDE.md](https://code.claude.com/docs/en/memory)
- [OpenAI: Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)
- [GitHub Docs: Prompt engineering for Copilot Chat](https://docs.github.com/en/copilot/concepts/prompting/prompt-engineering)
