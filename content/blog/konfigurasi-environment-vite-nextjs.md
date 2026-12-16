---
title: "Konfigurasi Environment Variable di Vite dan Next.js"
description: Perbedaan variabel publik dan rahasia, file .env per lingkungan, dan validasi saat aplikasi mulai.
date: 2026-12-16
thumbnail: /blog/konfigurasi-environment-vite-nextjs.webp
---

Di tutorial ini kamu akan menyiapkan konfigurasi environment yang rapi di dua proyek. Aplikasi React dengan Vite dan aplikasi Next.js. Hasil akhirnya, yaitu nilai berbeda untuk development dan produksi, pemisahan tegas antara variabel publik dan rahasia, serta validasi yang menghentikan aplikasi dengan pesan jelas jika ada nilai yang kosong atau salah.

URL API, ID analytics, atau alamat database berbeda di tiap lingkungan. Jika ditulis langsung di kode, setiap pindah lingkungan berarti mengubah kode, dan rahasia berisiko masuk ke Git.

## Prasyarat

- Node.js versi LTS terbaru dan npm.
- Dasar React dan TypeScript.
- Git terpasang.

## 1. Pahami dulu apa yang publik

| Alat | Masuk bundle browser jika diawali | Cara membaca |
| --- | --- | --- |
| Vite | `VITE_` | `import.meta.env.VITE_API_URL` |
| Next.js | `NEXT_PUBLIC_` | `process.env.NEXT_PUBLIC_API_URL` |

Prefix itu bukan pengaman, melainkan izin untuk dikirim ke browser. Apa pun yang masuk bundle bisa dibaca pengunjung lewat DevTools. Kata sandi database, secret key pembayaran, dan kunci penandatanganan token tidak boleh memakai prefix tersebut.

## 2. Siapkan proyek Vite

```bash
npm create vite@latest env-demo -- --template react-ts
cd env-demo
npm install
npm install zod
```

Vite sudah membaca file `.env` tanpa paket tambahan. `zod` dipakai untuk memvalidasi isinya.

## 3. Buat file per lingkungan

```bash
# .env : nilai bawaan semua mode
VITE_APP_NAME="Env Demo"

# .env.development : dipakai oleh npm run dev
VITE_API_URL=http://localhost:4000

# .env.production : dipakai oleh npm run build
VITE_API_URL=https://api.example.com
```

Ketiga blok itu adalah tiga file terpisah di akar proyek, sejajar dengan `package.json`. Saat nama variabel sama, file khusus mode seperti `.env.production` mengalahkan `.env`. Variabel yang sudah ada di environment proses, misalnya yang diatur di layanan CI, mengalahkan isi semua file.

Untuk nilai milik komputermu sendiri, pakai `.env.local` atau `.env.development.local`. Template Vite sudah mengabaikan `*.local` di `.gitignore`. File di atas aman di-commit **hanya** karena isinya nilai publik.

Buat juga `.env.example` berisi daftar nama variabel tanpa nilai rahasia, supaya anggota tim tahu apa yang harus diisi.

```bash
VITE_APP_NAME=
VITE_API_URL=
```

## 4. Validasi di satu tempat

Buat `src/env.ts`.

```ts
import { z } from "zod";

const skema = z.object({
  VITE_APP_NAME: z.string().min(1),
  VITE_API_URL: z.url(),
});

const hasil = skema.safeParse(import.meta.env);

if (!hasil.success) {
  throw new Error(`Environment tidak valid:\n${z.prettifyError(hasil.error)}`);
}

export const env = hasil.data;
```

`safeParse` memeriksa semua variabel sekaligus, jadi kamu mendapat daftar lengkap yang salah, bukan satu per satu. Komponen lain cukup mengimpor `env` dan mendapat tipe `string` tanpa tanda seru atau nilai cadangan. Pakai di `src/App.tsx`.

```tsx
import { env } from "./env";

export default function App() {
  return (
    <main>
      <h1>{env.VITE_APP_NAME}</h1>
      <p>API: {env.VITE_API_URL}</p>
    </main>
  );
}
```

## 5. Gagalkan build jika konfigurasi salah

Validasi di `src/env.ts` baru berjalan ketika halaman dibuka. Agar kesalahan tertangkap saat build, periksa juga di `vite.config.ts` memakai `loadEnv`.

```ts
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  for (const nama of ["VITE_APP_NAME", "VITE_API_URL"]) {
    if (!env[nama]) throw new Error(`Variabel ${nama} belum diisi (mode ${mode})`);
  }

  return { plugins: [react()] };
});
```

File konfigurasi tidak mendapat `import.meta.env` dari file `.env`, sehingga `loadEnv` diperlukan. Secara bawaan fungsi ini hanya mengembalikan variabel ber-prefix `VITE_`.

Nilai `import.meta.env` ditanam ke JavaScript saat build. Mengubah variabel di server setelah build tidak berpengaruh; aplikasi harus dibangun ulang.

## 6. Terapkan di Next.js

```bash
npx create-next-app@latest env-next --ts --app --src-dir
cd env-next
npm install zod server-only
```

Next.js juga membaca `.env`, `.env.development`, `.env.production`, dan `.env.local`. Isi `.env.local` seperti berikut.

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000
DATABASE_URL=postgres://user:password@localhost:5432/contoh
```

`.gitignore` bawaan `create-next-app` mengabaikan file `.env*`. Jika ingin meng-commit `.env.example`, tambahkan baris `!.env.example`.

Pisahkan skema publik dan rahasia menjadi dua file. Pertama, `src/env/client.ts`.

```ts
import { z } from "zod";

export const clientEnv = z
  .object({ NEXT_PUBLIC_API_URL: z.url() })
  .parse({
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  });
```

Nama variabel harus ditulis utuh. Next.js mengganti teks `process.env.NEXT_PUBLIC_API_URL` saat build, sehingga akses dinamis seperti `process.env[nama]` atau melempar `process.env` langsung ke skema akan menghasilkan `undefined` di browser.

Kedua, `src/env/server.ts`.

```ts
import "server-only";
import { z } from "zod";

export const serverEnv = z
  .object({ DATABASE_URL: z.url() })
  .parse(process.env);
```

Import `server-only` membuat build gagal jika file ini terimpor oleh Client Component. Ini jaring pengaman yang jauh lebih andal daripada mengandalkan ingatan.

Ganti `src/app/page.tsx` untuk memakai keduanya.

```tsx
import { connection } from "next/server";
import { clientEnv } from "@/env/client";
import { serverEnv } from "@/env/server";

export default async function Page() {
  await connection();
  const host = new URL(serverEnv.DATABASE_URL).host;

  return (
    <main>
      <p>API publik: {clientEnv.NEXT_PUBLIC_API_URL}</p>
      <p>Host database: {host}</p>
    </main>
  );
}
```

`await connection()` menandai halaman agar dirender saat ada request, sehingga variabel server dibaca dari environment yang sedang berjalan, bukan dibekukan saat build. Halaman ini menampilkan host hanya sebagai demonstrasi; di aplikasi nyata, jangan kirim detail infrastruktur ke pengunjung.

Terakhir, agar variabel publik diperiksa sejak build, impor skemanya di `next.config.ts`.

```ts
import type { NextConfig } from "next";
import "./src/env/client";

const nextConfig: NextConfig = {};

export default nextConfig;
```

## 7. Uji hasilnya

Di proyek Vite, kosongkan `VITE_API_URL` di `.env.development`, lalu jalankan `npm run dev`. Server harus berhenti dengan pesan yang menyebut nama variabelnya. Di Next.js, isi URL dengan teks sembarang dan jalankan `npm run build`; Zod akan melaporkan format yang tidak valid.

## Error yang sering muncul

**Nilai selalu `undefined` di browser.** Prefix salah atau tidak ada.

**Perubahan `.env` tidak terasa.** Restart dev server, dan untuk produksi lakukan build ulang.

**Angka atau boolean berperilaku aneh.** Semua environment variable adalah string, jadi `"false"` bernilai truthy. Gunakan `z.coerce.number()` atau `z.stringbool()`.

**Image Docker yang sama dipakai di staging dan produksi, tetapi URL tidak berubah.** Variabel publik sudah tertanam saat build. Bangun image per lingkungan, atau kirim nilainya dari server saat runtime.

**Rahasia terlanjur ter-commit.** Segera ganti kuncinya. Menghapus file di commit berikutnya tidak menghapusnya dari riwayat Git.

## Rangkuman

Beri prefix publik hanya pada nilai yang memang boleh dilihat siapa pun, simpan nilai lokal di file yang tidak di-commit, validasi di satu modul, dan pastikan kesalahan muncul saat build. Di Next.js, pisahkan modul server dan klien serta lindungi modul server dengan `server-only`.

## Referensi

- [Vite, Env Variables and Modes](https://vite.dev/guide/env-and-mode)
- [Vite, Menggunakan environment variable di konfigurasi](https://vite.dev/config/)
- [Next.js, Environment Variables](https://nextjs.org/docs/app/guides/environment-variables)
- [Next.js, connection](https://nextjs.org/docs/app/api-reference/functions/connection)
- [Zod](https://zod.dev)
