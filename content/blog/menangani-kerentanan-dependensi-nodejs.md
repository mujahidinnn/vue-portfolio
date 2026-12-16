---
title: "Proyek Node.js Terkena Vulnerability: Apa yang Harus Dilakukan"
description: Membaca hasil npm audit, menentukan prioritas, memperbarui dependensi transitif, dan memasang pemeriksaan otomatis.
date: 2026-12-16
thumbnail: /blog/menangani-kerentanan-dependensi-nodejs.webp
draft: true
---

Peringatan kerentanan tidak selalu berarti aplikasi bisa diserang, tetapi perlu diperiksa.

## 1. Lihat apa yang terkena

```bash
npm audit
npm audit --omit=dev
npm ls nama-paket
```

`--omit=dev` memisahkan paket yang ikut ke produksi. `npm ls` menunjukkan siapa yang membawa paket tersebut.

## 2. Tentukan prioritas

- Apakah paketnya berjalan di produksi, atau hanya alat build?
- Apakah fungsi yang rentan benar-benar dipanggil?
- Apakah masukan dari pengguna bisa sampai ke fungsi itu?

## 3. Perbaiki

```bash
npm audit fix
```

`npm audit fix --force` dapat menaikkan versi mayor dan merusak aplikasi. Jalankan hanya setelah membaca perubahan yang akan terjadi.

Jika paketnya dibawa dependensi lain yang belum diperbarui, paksa versinya lewat `package.json`:

```json
{
  "overrides": {
    "nama-paket": "^2.1.4"
  }
}
```

Setelah itu jalankan `npm install`, build, dan test.

## 4. Jangan lupa runtime-nya

Node.js sendiri juga menerima rilis keamanan. Pakai versi LTS yang masih didukung dan catat di proyek:

```json
{ "engines": { "node": ">=22" } }
```

## 5. Otomatiskan

Aktifkan Dependabot di GitHub dan jalankan pemeriksaan di CI:

```bash
npm ci
npm audit --omit=dev --audit-level=high
```

Jika paket berbahaya sempat terpasang, memperbarui saja tidak cukup. Ganti juga token dan kunci yang ada di mesin tersebut.
