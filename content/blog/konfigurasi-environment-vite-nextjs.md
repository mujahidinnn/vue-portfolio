---
title: "Konfigurasi Environment Variable di Vite dan Next.js"
description: Perbedaan variabel publik dan rahasia, file .env per lingkungan, dan validasi saat aplikasi mulai.
date: 2026-12-16
thumbnail: /blog/konfigurasi-environment-vite-nextjs.webp
draft: true
---

URL API, kunci peta, dan pengaturan lain sebaiknya tidak ditulis di dalam kode.

## 1. Prefix menentukan apa yang sampai ke browser

| Alat | Masuk bundle browser jika diawali | Cara membaca |
| --- | --- | --- |
| Vite | `VITE_` | `import.meta.env.VITE_API_URL` |
| Next.js | `NEXT_PUBLIC_` | `process.env.NEXT_PUBLIC_API_URL` |

Apa pun yang masuk bundle bisa dibaca pengunjung. Kata sandi database dan secret key tidak boleh memakai prefix tersebut.

## 2. File per lingkungan

```bash
.env              # nilai bawaan
.env.local        # milik komputer sendiri, tidak di-commit
.env.production   # dipakai saat build produksi
.env.example      # daftar nama variabel tanpa nilai, di-commit
```

Nilai publik ditanam saat build. Mengubahnya di server setelah build tidak berpengaruh; aplikasi perlu dibangun ulang.

## 3. Validasi di satu tempat

```ts
const wajib = (nama: string, nilai?: string) => {
  if (!nilai) throw new Error(`Variabel ${nama} belum diisi`);
  return nilai;
};

export const env = {
  apiUrl: wajib("VITE_API_URL", import.meta.env.VITE_API_URL),
};
```

Kesalahan konfigurasi langsung terlihat, tidak menunggu request pertama gagal. Di Next.js, tulis `process.env.NEXT_PUBLIC_API_URL` secara utuh; akses dinamis seperti `process.env[nama]` tidak diganti saat build.

## 4. Jika terlanjur ter-commit

Ganti kuncinya. Menghapus file di commit berikutnya tidak menghapusnya dari riwayat Git.
