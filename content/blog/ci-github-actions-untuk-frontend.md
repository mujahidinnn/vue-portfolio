---
title: "Tutorial CI untuk Proyek Frontend dengan GitHub Actions"
description: Menjalankan instalasi, pemeriksaan tipe, test, dan build otomatis pada setiap pull request.
date: 2026-12-16
thumbnail: /blog/ci-github-actions-untuk-frontend.webp
draft: true
---

CI menangkap build yang rusak sebelum masuk `main`.

## 1. Berkas workflow

Simpan sebagai `.github/workflows/ci.yml`:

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
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run typecheck --if-present
      - run: npm test --if-present
      - run: npm run build
```

`npm ci` memasang persis sesuai `package-lock.json`, sehingga file itu harus ikut di-commit.

## 2. Nilai konfigurasi

```yaml
      - run: npm run build
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
```

Pakai `vars` untuk nilai publik dan `secrets` untuk rahasia. Ingat, apa pun yang berawalan `VITE_` akan masuk ke bundle.

## 3. Wajibkan sebelum merge

Di pengaturan repo, buat aturan proteksi untuk `main` dan jadikan job `build` sebagai pemeriksaan wajib.
