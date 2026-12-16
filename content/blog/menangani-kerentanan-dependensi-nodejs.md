---
title: "Proyek Node.js Terkena Vulnerability, Apa yang Harus Dilakukan?"
description: Membaca hasil npm audit, menentukan prioritas, memperbarui dependensi transitif, dan memasang pemeriksaan otomatis.
date: 2026-12-16
thumbnail: /blog/menangani-kerentanan-dependensi-nodejs.webp
---
`npm install` selesai, lalu muncul tulisan seperti "5 vulnerabilities". Di tutorial ini kamu akan belajar membaca peringatan itu, menentukan mana yang mendesak, memperbaikinya tanpa merusak aplikasi, dan memasang pemeriksaan otomatis.

Peringatan kerentanan tidak selalu berarti aplikasimu bisa diserang. Sebaliknya, mengabaikan semuanya juga berbahaya. Yang kamu butuhkan adalah alur yang jelas: lihat, nilai, perbaiki, verifikasi, lalu cegah.

## Prasyarat

- Node.js 24 LTS dan npm.
- Proyek dengan `package.json` dan `package-lock.json`.
- Git, supaya setiap perubahan bisa dibatalkan.

Pada contoh di bawah, `nama-paket` adalah pengganti nama paket yang muncul di laporanmu.

## Langkah 1: Mulai dari kondisi bersih

```bash
git status
git switch -c fix/dependensi
npm ci
npm test --if-present
npm run build --if-present
```

Buat branch khusus dan pastikan test serta build lolos sebelum mengubah apa pun. Dengan begitu, jika ada yang rusak setelah pembaruan, kamu tahu penyebabnya adalah pembaruan itu. `npm ci` memasang versi persis seperti di lockfile.

Jika proyek belum punya lockfile, buat dengan `npm install --package-lock-only`, karena `npm audit` membutuhkannya.

## Langkah 2: Baca hasil audit

```bash
npm audit
npm audit --json > audit.json
```

`npm audit` mengirim daftar dependensimu ke registry, lalu menampilkan paket yang cocok dengan advisory keamanan. Bentuk laporannya kira-kira begini:

```text
nama-paket  <2.1.4
Severity: high
Deskripsi singkat masalah - tautan advisory
fix available via `npm audit fix`
node_modules/nama-paket
  paket-induk  *
  Depends on vulnerable versions of nama-paket
```

Perhatikan lima hal: rentang versi yang terdampak, tingkat keparahan (`low`, `moderate`, `high`, `critical`), tautan advisory, ketersediaan perbaikan, dan paket mana yang bergantung padanya. Buka tautan advisory-nya. Di sana dijelaskan fungsi atau konfigurasi mana yang rentan, serta versi yang sudah diperbaiki. File JSON berguna jika laporannya panjang atau ingin diolah. Hapus setelah selesai agar tidak ikut ter-commit.

## Langkah 3: Cari asal paketnya

```bash
npm ls nama-paket
npm explain nama-paket
```

`npm ls` menampilkan pohon dependensi yang mengarah ke paket itu, sedangkan `npm explain` menjelaskan alasan paket tersebut terpasang. Hasilnya menentukan cara memperbaiki:

- **Dependensi langsung:** tercantum di `package.json`, dan bisa kamu perbarui sendiri.
- **Dependensi transitif:** dibawa oleh paket lain, sehingga pembaruannya bergantung pada rentang versi yang diizinkan paket induk.

## Langkah 4: Tentukan prioritas

```bash
npm audit --omit=dev
```

Perintah ini mengabaikan `devDependencies`, sehingga yang tersisa adalah paket yang ikut ke produksi. Lalu jawab tiga pertanyaan:

1. Apakah paketnya berjalan di produksi, atau hanya alat build dan test?
2. Apakah fungsi yang rentan benar-benar dipanggil?
3. Apakah masukan dari pengguna bisa sampai ke fungsi itu?

Kerentanan di parser yang memproses unggahan pengguna jauh lebih mendesak daripada di alat yang hanya berjalan di komputer developer. Namun jangan menganggap dev dependency selalu aman, karena alat build punya akses ke kode dan secret di mesin CI. Tingkat keparahan adalah titik awal, konteks aplikasimu yang menentukan urutan.

## Langkah 5: Perbaiki dari cara paling aman

Coba pembaruan otomatis dalam rentang versi yang sudah diizinkan:

```bash
npm audit fix --dry-run
npm audit fix
git diff package.json package-lock.json
```

`--dry-run` memperlihatkan rencana tanpa mengubah apa pun. Setelah itu baca diff-nya supaya kamu tahu apa yang berganti.

Jika masih tersisa dan paketnya dependensi langsung, naikkan versinya secara eksplisit:

```bash
npm outdated
npm view nama-paket versions
npm install nama-paket@^2.1.4
```

`npm outdated` membandingkan versi terpasang dengan versi terbaru. Kalau pembaruannya lintas versi mayor, baca changelog atau panduan migrasinya lebih dulu, karena API-nya boleh berubah.

`npm audit fix --force` bisa memasang versi mayor baru, bahkan menurunkan versi paket induk. Jangan jalankan tanpa memeriksa rencananya.

## Langkah 6: Paksa versi transitif dengan overrides

Kadang versi perbaikan sudah ada, tetapi paket induk masih meminta versi lama. Gunakan `overrides` di `package.json`:

```json
{
  "overrides": {
    "nama-paket": "^2.1.4"
  }
}
```

Jika hanya ingin berlaku untuk satu induk:

```json
{
  "overrides": {
    "paket-induk": {
      "nama-paket": "^2.1.4"
    }
  }
}
```

Lalu terapkan dan periksa:

```bash
npm install
npm ls nama-paket
```

`npm ls` seharusnya menampilkan versi baru dengan keterangan `overridden`. Ingat bahwa kamu memaksa paket induk memakai versi yang mungkin tidak pernah diujinya, terutama jika beda versi mayor. Catat alasannya di pesan commit, dan hapus override setelah paket induk merilis pembaruan.

Kalau belum ada versi perbaikan, pertimbangkan mematikan fitur yang terdampak, memvalidasi atau membatasi masukan sebelum sampai ke paket itu, atau menggantinya dengan paket lain.

## Langkah 7: Verifikasi

```bash
npm ci
npm test --if-present
npm run build --if-present
npm audit --omit=dev
```

Instalasi ulang dari lockfile memastikan hasilnya bisa diulang di mesin lain. Test dan build memastikan aplikasi tetap bekerja. Coba juga secara manual fitur yang memakai paket tersebut, lalu commit `package.json` dan `package-lock.json` bersama-sama.

## Langkah 8: Periksa runtime Node.js

Node.js sendiri juga menerima rilis keamanan, dan `npm audit` tidak memeriksanya. Pakai versi LTS yang masih didukung dan catat di proyek:

```json
{ "engines": { "node": ">=24" } }
```

```bash
echo "24" > .nvmrc
node -v
```

`engines` hanya menghasilkan peringatan, kecuali kamu menambahkan `engine-strict=true` di `.npmrc`. Perbarui juga base image Docker dan versi Node di CI.

## Versi final: otomatisasi

Buat `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    groups:
      minor-dan-patch:
        update-types: [minor, patch]
```

Lalu `.github/workflows/audit.yml`:

```yaml
name: Audit

on:
  pull_request:
  schedule:
    - cron: "0 1 * * 1"

permissions:
  contents: read

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      - run: npm audit --omit=dev --audit-level=high
```

Dependabot membuka pull request pembaruan setiap minggu, dan `groups` menggabungkan pembaruan kecil agar tidak membanjiri. Aktifkan juga Dependabot alerts di pengaturan repositori. Workflow audit gagal hanya jika ada temuan `high` atau `critical` pada dependensi produksi. Jadwal mingguan penting karena advisory baru bisa terbit walaupun kodemu tidak berubah. `--ignore-scripts` mencegah script instalasi paket berjalan di job ini.

## Error yang sering muncul

**`ENOLOCK`.** Lockfile tidak ada. Jalankan `npm install --package-lock-only`.

**`ERESOLVE unable to resolve dependency tree`.** Ada konflik peer dependency. Baca paket mana yang berbenturan dan perbarui bersamaan. Hindari `--force` sebagai jalan pintas.

**`EOVERRIDE`.** Override untuk dependensi langsung tidak sama dengan spesifikasi di `dependencies`. Samakan versinya, atau tulis `"$nama-paket"` sebagai nilai override.

**Peringatan masih ada setelah `audit fix`.** Paket induk membatasi versinya. Lihat `npm explain`, lalu perbarui induknya atau pakai `overrides`.

## Jika paketnya berbahaya, bukan sekadar rentan

Paket yang sengaja disusupi kode jahat berbeda ceritanya. Memperbarui saja tidak cukup. Anggap mesin yang memasangnya sudah terekspos: hapus paketnya, ikuti petunjuk di advisory, dan ganti semua token serta kunci yang tersimpan di mesin dan CI tersebut.

## Ringkasan

Baca advisory, cari asal paket, prioritaskan berdasarkan paparan nyata, perbaiki dari cara paling ringan, verifikasi dengan test dan build, lalu otomatisasikan. Dilakukan rutin, pembaruannya kecil-kecil dan jauh lebih mudah ditangani.

## Referensi

- [npm audit](https://docs.npmjs.com/cli/commands/npm-audit)
- [package.json: overrides](https://docs.npmjs.com/cli/configuring-npm/package-json#overrides)
- [npm explain](https://docs.npmjs.com/cli/commands/npm-explain)
- [GitHub Advisory Database](https://github.com/advisories)
- [GitHub Docs: Dependabot](https://docs.github.com/en/code-security/dependabot)
- [Node.js: Release schedule](https://nodejs.org/en/about/previous-releases)
