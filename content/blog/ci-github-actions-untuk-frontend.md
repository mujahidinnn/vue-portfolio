---
title: "Tutorial CI untuk Proyek Frontend dengan GitHub Actions"
description: Menjalankan instalasi, pemeriksaan tipe, test, dan build otomatis pada setiap pull request.
date: 2026-12-16
thumbnail: /blog/ci-github-actions-untuk-frontend.webp
---
Di tutorial ini kamu akan membuat pipeline CI (Continuous Integration) untuk proyek frontend. Setiap ada pull request, GitHub akan memasang dependensi dari nol, menjalankan lint, pemeriksaan tipe, test, dan build. Jika salah satunya gagal, pull request ditandai merah dan tidak bisa di-merge.

Manfaatnya sederhana: kode yang hanya berjalan di satu komputer ketahuan sebelum masuk ke `main`. File yang lupa di-commit, dependensi yang lupa dicatat, atau error tipe akan muncul di CI, bukan saat deploy.

## Prasyarat

- Repositori GitHub berisi proyek frontend berbasis npm.
- Node.js 24 LTS dan Git di komputermu.
- Akses admin ke repositori, untuk memasang aturan proteksi branch.

Contoh di bawah memakai Vite dengan React dan TypeScript, tetapi polanya sama untuk Vue atau Svelte.

## Langkah 1: Siapkan proyek

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install
npm i -D vitest
git init -b main
```

Vite membuat proyek, lalu Vitest ditambahkan sebagai test runner. Jika kamu sudah punya proyek dan repositori, cukup pastikan `package-lock.json` sudah di-commit dan `node_modules` tercantum di `.gitignore`.

## Langkah 2: Rapikan script di package.json

CI sebaiknya memanggil script yang juga bisa kamu jalankan sendiri. Sesuaikan bagian `scripts`:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "typecheck": "tsc -b",
    "test": "vitest run",
    "preview": "vite preview"
  }
}
```

Biarkan script `lint` sesuai bawaan proyekmu (bisa `oxlint` atau `eslint .`). `typecheck` memeriksa tipe tanpa membuat bundle. `vitest run` menjalankan test satu kali lalu keluar, berbeda dengan `vitest` yang terus memantau perubahan file.

## Langkah 3: Tambahkan satu test

Buat `src/format.ts`:

```ts
export const formatRupiah = (nilai: number) => `Rp${nilai.toLocaleString("id-ID")}`;
```

Lalu `src/format.test.ts`:

```ts
import { expect, test } from "vitest";
import { formatRupiah } from "./format";

test("memisahkan ribuan dengan titik", () => {
  expect(formatRupiah(15000)).toBe("Rp15.000");
});
```

Vitest keluar dengan status gagal jika tidak menemukan satu pun file test, jadi minimal satu test diperlukan. Sekarang jalankan seluruh pemeriksaan di komputermu:

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Kalau semuanya lolos di sini, kamu punya dasar yang jelas. Kegagalan di CI nanti berarti ada perbedaan lingkungan atau file yang tertinggal.

## Langkah 4: Buat workflow

Buat file `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```

`on` menentukan pemicunya: semua pull request, dan setiap push ke `main`. `permissions` membatasi token otomatis hanya untuk membaca isi repositori, karena pemeriksaan ini tidak perlu menulis apa pun. Job `build` berjalan di mesin Ubuntu baru yang kosong setiap kali.

`actions/checkout` mengambil kode, sedangkan `actions/setup-node` memasang Node.js. Opsi `cache: npm` menyimpan cache unduhan npm berdasarkan isi lockfile, sehingga instalasi berikutnya lebih cepat. Cache ini bukan `node_modules`, jadi `npm ci` tetap dijalankan. Perintah `npm ci` memasang persis sesuai `package-lock.json` dan gagal jika lockfile tidak cocok.

Setiap `run` adalah satu langkah. Jika satu langkah gagal, langkah sesudahnya tidak dijalankan.

## Langkah 5: Push dan buka pull request

Buat repositori kosong di GitHub, lalu hubungkan:

```bash
git add .
git commit -m "ci: tambah workflow"
git remote add origin git@github.com:akun-kamu/web.git
git push -u origin main
git switch -c fitur/coba-ci
```

Ubah sesuatu, commit, push branch tersebut, lalu buka pull request. Di bagian bawah halaman pull request akan muncul pemeriksaan `build`. Klik untuk melihat log tiap langkah. Coba juga sengaja merusak test (ubah `Rp15.000` menjadi nilai lain) supaya kamu tahu bagaimana tampilan kegagalannya.

## Langkah 6: Kelola konfigurasi build

Aplikasi Vite sering butuh nilai seperti alamat API. Di GitHub, buka **Settings > Secrets and variables > Actions**, tambahkan variable `VITE_API_URL`, lalu pakai di langkah build:

```yaml
      - run: npm run build
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
```

Pakai `vars` untuk nilai publik dan `secrets` untuk nilai rahasia seperti token deploy. Ingat, apa pun yang berawalan `VITE_` akan tertanam di bundle dan bisa dibaca pengguna, sekalipun sumbernya `secrets`. Secret juga tidak diberikan ke workflow dari pull request yang berasal dari fork.

## Versi final

Workflow lengkap berikut menambahkan tiga hal: pembatalan run yang usang, batas waktu, dan penyimpanan hasil build.

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
      - uses: actions/upload-artifact@v7
        with:
          name: dist
          path: dist/
          retention-days: 7
```

`concurrency` membatalkan run lama di branch yang sama ketika kamu push lagi. `timeout-minutes` mencegah job yang macet berjalan berjam-jam. Artifact `dist` bisa diunduh dari halaman run untuk memeriksa hasil build.

## Langkah 7: Wajibkan sebelum merge

Workflow saja hanya memberi tanda. Agar benar-benar menghalangi merge:

1. Buka **Settings > Rules > Rulesets**, lalu buat branch ruleset baru.
2. Set statusnya **Active** dan targetkan default branch.
3. Aktifkan **Require a pull request before merging**.
4. Aktifkan **Require status checks to pass**, lalu tambahkan `build`.

Nama pemeriksaan mengikuti nama job, dan baru muncul di daftar pencarian setelah pernah berjalan. Ketersediaan ruleset pada repositori privat tergantung paket GitHub yang dipakai.

## Error yang sering muncul

**`npm ci` gagal: lockfile tidak sinkron atau tidak ada.** Jalankan `npm install` di komputermu dan commit `package-lock.json`.

**Modul tidak ditemukan, padahal di komputer jalan.** Runner Linux membedakan huruf besar dan kecil. `import Tombol from "./tombol"` gagal jika filenya `Tombol.tsx`.

**`Missing script: "typecheck"`.** Nama di workflow harus sama dengan di `package.json`. Tambahkan script-nya, atau pakai `npm run typecheck --if-present` jika memang opsional.

**Job tidak pernah selesai.** Script test masih dalam mode watch atau menjalankan server. Pastikan memakai `vitest run`.

**Workflow tidak muncul sama sekali.** Cek lokasi file harus `.github/workflows/`, dan indentasi YAML memakai spasi.

## Ringkasan

Kamu sekarang punya CI yang memasang dependensi secara bersih, menjalankan lint, typecheck, test, dan build, lalu menjadi syarat merge. Mulai dari pipeline kecil ini. Tambahkan langkah lain hanya ketika ada masalah nyata yang ingin dicegah, dan jaga agar tetap cepat supaya tidak dihindari.

## Referensi

- [GitHub Docs: GitHub Actions](https://docs.github.com/en/actions)
- [GitHub Docs: Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [actions/checkout](https://github.com/actions/checkout)
- [actions/setup-node](https://github.com/actions/setup-node)
- [GitHub Docs: About rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [npm ci](https://docs.npmjs.com/cli/commands/npm-ci)
- [Vitest: Command Line Interface](https://vitest.dev/guide/cli)
