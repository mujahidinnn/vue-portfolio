---
title: "Membuat Tabel Dinamis di React dari Konfigurasi Kolom"
description: Satu komponen tabel untuk banyak halaman, dengan kolom, format, dan visibilitas yang ditentukan oleh data.
date: 2026-12-16
thumbnail: /blog/tabel-dinamis-dari-konfigurasi.webp
---

Di dashboard admin, belasan halaman sering berisi tabel yang hampir sama, yaitu daftar produk, daftar pengguna, daftar transaksi. Yang berbeda hanya kolomnya, cara nilainya ditampilkan, dan sumber datanya. Kalau setiap halaman menyalin markup `<table>` sendiri, satu perubahan kecil (misalnya pesan saat data kosong) harus diulang di semua halaman.

Di tutorial ini kamu akan membuat satu komponen `Tabel` yang dikendalikan oleh konfigurasi kolom. Komponennya mendukung format angka dan tanggal, tampilan khusus per sel, menyembunyikan kolom, keadaan data kosong, dan konfigurasi kolom yang dikirim dari server. Semuanya tanpa library tambahan.

## Prasyarat

- Node.js versi LTS yang didukung Vite dan npm.
- Sudah mengenal dasar React, yaitu komponen, props, dan `useState`.
- Sedikit TypeScript, terutama `type`. Bagian generik dijelaskan sambil jalan.

## 1. Siapkan proyek

```bash
npm create vite@latest tabel-dinamis -- --template react-ts
cd tabel-dinamis
npm install
npm run dev
```

Perintah pertama membuat proyek React dengan TypeScript. Jika Vite menanyakan hal tambahan, pilih saja jawaban bawaannya. Setelah `npm run dev` berjalan, buka alamat lokal yang tampil di terminal. Kita hanya akan menyentuh folder `src`.

## 2. Siapkan data contoh

```ts
// src/data.ts
export type Produk = {
  id: number;
  nama: string;
  harga: number;
  stok: number;
  diperbarui: string;
};

export const produk: Produk[] = [
  { id: 1, nama: "Kopi Bubuk 200 g", harga: 32000, stok: 48, diperbarui: "2026-11-02" },
  { id: 2, nama: "Teh Melati", harga: 15000, stok: 0, diperbarui: "2026-11-18" },
  { id: 3, nama: "Gula Aren Cair", harga: 27500, stok: 7, diperbarui: "2026-12-01" },
];
```

Data ini sengaja memuat beberapa jenis nilai, yaitu teks, angka biasa, uang, dan tanggal. Ada juga stok nol, supaya nanti terlihat bahwa angka `0` tetap tampil dan tidak dianggap kosong. Tanggal disimpan sebagai string `YYYY-MM-DD`, bentuk yang lazim kamu terima dari API.

## 3. Kumpulkan format di satu tempat

```ts
// src/format.ts
const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export const FORMAT = {
  teks: (v: unknown) => String(v ?? "-"),
  angka: (v: unknown) => Number(v).toLocaleString("id-ID"),
  rupiah: (v: unknown) => rupiah.format(Number(v)),
  tanggal: (v: unknown) =>
    new Date(String(v)).toLocaleDateString("id-ID", { dateStyle: "medium", timeZone: "UTC" }),
};

export type NamaFormat = keyof typeof FORMAT;
```

`Intl.NumberFormat` sudah tersedia di browser, jadi tidak perlu library untuk format rupiah. Objek formatter dibuat sekali di luar fungsi karena pembuatannya relatif mahal jika diulang untuk setiap sel. Opsi `timeZone: "UTC"` penting. String tanggal tanpa jam dibaca sebagai tengah malam UTC, sehingga di zona waktu negatif tanggalnya bisa mundur sehari. Tipe `NamaFormat` membuat salah ketik nama format langsung ditolak TypeScript.

## 4. Definisikan bentuk kolom

```tsx
import type { ReactNode } from "react";

export type Kolom<T> = {
  key: keyof T & string;
  label: string;
  format?: NamaFormat;
  render?: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  hidden?: boolean;
};
```

Inilah inti tutorialnya. Kolom menjadi data biasa. `keyof T & string` berarti `key` harus salah satu nama properti dari baris, jadi menulis `"hargaa"` akan gagal saat kompilasi, bukan diam-diam menghasilkan kolom kosong. Ada dua cara mengatur tampilan. `format` dipakai untuk kasus umum dan bisa disimpan sebagai string biasa. `render` dipakai saat kamu butuh JSX, misalnya badge atau tombol, dan menerima seluruh baris sehingga bisa menggabungkan beberapa nilai.

## 5. Buat komponen tabel

```tsx
// src/Tabel.tsx
import type { ReactNode } from "react";
import { FORMAT, type NamaFormat } from "./format";

export type Kolom<T> = {
  key: keyof T & string;
  label: string;
  format?: NamaFormat;
  render?: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  hidden?: boolean;
};

type Props<T> = {
  judul: string;
  kolom: Kolom<T>[];
  data: T[];
  kosong?: string;
};

export function Tabel<T extends { id: string | number }>({
  judul,
  kolom,
  data,
  kosong = "Belum ada data.",
}: Props<T>) {
  const tampil = kolom.filter((k) => !k.hidden);

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <caption>{judul}</caption>
        <thead>
          <tr>
            {tampil.map((k) => (
              <th key={k.key} scope="col" style={{ textAlign: k.align ?? "left" }}>
                {k.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.length === 0 && (
            <tr>
              <td colSpan={tampil.length}>{kosong}</td>
            </tr>
          )}
          {data.map((row) => (
            <tr key={row.id}>
              {tampil.map((k) => (
                <td key={k.key} style={{ textAlign: k.align ?? "left" }}>
                  {k.render ? k.render(row) : FORMAT[k.format ?? "teks"](row[k.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

`<T extends { id: string | number }>` membuat komponen ini menerima jenis baris apa pun asalkan punya `id`. `id` itu dipakai sebagai `key` React, sehingga state di dalam baris tidak tertukar ketika urutan data berubah. Urutan prioritas isi sel jelas. `render` menang, lalu `format`, lalu teks biasa. Elemen `caption` dan `scope="col"` membantu pembaca layar memahami tabel, sedangkan pembungkus `overflowX` mencegah tabel lebar merusak tata letak di ponsel.

## 6. Izinkan pengguna menyembunyikan kolom

```tsx
const [sembunyi, setSembunyi] = useState<string[]>([]);

const kolomAktif = kolom.map((k) => ({ ...k, hidden: sembunyi.includes(k.key) }));

const toggle = (key: string) =>
  setSembunyi((lama) =>
    lama.includes(key) ? lama.filter((x) => x !== key) : [...lama, key],
  );
```

Yang disimpan di state hanya daftar `key` yang disembunyikan, bukan salinan konfigurasi. Konfigurasi asli tetap satu sumber kebenaran, dan `kolomAktif` dihitung ulang setiap render. Komponen `Tabel` tidak perlu diubah sama sekali, karena ia sudah menghormati properti `hidden`.

## 7. Terima konfigurasi dari server

Kadang susunan kolom ditentukan server, misalnya berbeda per peran pengguna. Server cukup mengirim data polos seperti ini.

```ts
const dariServer = `[
  { "key": "nama", "label": "Nama" },
  { "key": "harga", "label": "Harga", "format": "rupiah", "align": "right" }
]`;
```

JSON tidak bisa membawa fungsi, dan itu justru bagus. Server memilih format lewat nama, sedangkan kode formatnya tetap ada di frontend. Jangan pernah menjalankan kode atau menyisipkan HTML kiriman server sebagai "format", karena itu membuka celah XSS. Karena data dari luar tidak dijamin cocok dengan tipe TypeScript, periksa sebelum dipakai.

```ts
// src/kolomServer.ts
import { FORMAT } from "./format";
import type { Kolom } from "./Tabel";

export function bacaKolom<T>(json: string, keyDikenal: (keyof T & string)[]): Kolom<T>[] {
  const mentah: Partial<Kolom<T>>[] = JSON.parse(json);

  return mentah.flatMap((k) => {
    const key = keyDikenal.find((x) => x === k.key);
    if (!key) return [];
    const format = k.format && k.format in FORMAT ? k.format : "teks";
    return [{ key, label: k.label ?? key, format, align: k.align }];
  });
}
```

Kolom dengan `key` asing dibuang, dan format yang tidak dikenal jatuh ke teks biasa. Dengan begitu, server yang lebih baru dari frontend tidak membuat halaman rusak. Perlu diingat bahwa menyembunyikan kolom di browser bukan pengamanan. Data rahasia harus disaring di server sebelum dikirim.

## Komponen akhir

`src/Tabel.tsx` sudah lengkap di langkah 5. Sekarang rangkai semuanya di `App.tsx`.

```tsx
// src/App.tsx
import { useState } from "react";
import { produk, type Produk } from "./data";
import { Tabel, type Kolom } from "./Tabel";

const kolom: Kolom<Produk>[] = [
  { key: "nama", label: "Nama" },
  { key: "harga", label: "Harga", format: "rupiah", align: "right" },
  {
    key: "stok",
    label: "Stok",
    align: "right",
    render: (row) => (row.stok === 0 ? <strong>Habis</strong> : row.stok),
  },
  { key: "diperbarui", label: "Diperbarui", format: "tanggal" },
];

export default function App() {
  const [sembunyi, setSembunyi] = useState<string[]>([]);
  const kolomAktif = kolom.map((k) => ({ ...k, hidden: sembunyi.includes(k.key) }));

  const toggle = (key: string) =>
    setSembunyi((lama) =>
      lama.includes(key) ? lama.filter((x) => x !== key) : [...lama, key],
    );

  return (
    <main>
      <fieldset>
        <legend>Tampilkan kolom</legend>
        {kolom.map((k) => (
          <label key={k.key}>
            <input
              type="checkbox"
              checked={!sembunyi.includes(k.key)}
              onChange={() => toggle(k.key)}
            />
            {k.label}
          </label>
        ))}
      </fieldset>

      <Tabel judul="Daftar produk" kolom={kolomAktif} data={produk} />
    </main>
  );
}
```

Perhatikan bahwa halaman ini hampir seluruhnya berisi konfigurasi. Untuk tabel pengguna atau transaksi, kamu cukup menulis array kolom baru dan mengoper datanya. Array `kolom` diletakkan di luar komponen karena isinya tidak berubah antar render.

## Error umum dan cara memperbaikinya

**`Type '"hargaa"' is not assignable to type ...`.** Nama `key` tidak ada di tipe baris. Perbaiki ejaannya atau tambahkan properti itu ke tipe.

**Peringatan `Each child in a list should have a unique "key" prop`.** Biasanya karena `id` kosong atau ganda di data. Pastikan setiap baris punya `id` unik, jangan menambalnya dengan indeks array.

**Sel menampilkan `[object Object]`.** Nilai kolom berupa objek, misalnya `kategori: { nama }`. Beri `render: (row) => row.kategori.nama`.

**Tampil `Invalid Date` atau `NaN`.** Format tidak cocok dengan isi data, atau nilainya kosong. Cek respons API, lalu tangani nilai kosong di `render`.

**`'Kolom' is a type and must be imported using a type-only import`.** Template Vite mengaktifkan `verbatimModuleSyntax`. Impor tipe dengan `import { Tabel, type Kolom }` seperti contoh di atas.

## Ringkasan

Kamu sudah membuat tabel yang digerakkan konfigurasi, yaitu kolom ditulis sebagai data, format dikumpulkan di satu objek, tampilan khusus memakai `render`, dan konfigurasi dari server divalidasi sebelum dipakai. Kalau nanti butuh sorting, pagination, atau pemilihan baris, pertimbangkan TanStack Table daripada menambah semuanya sendiri. Array kolom yang kamu tulis mudah dipetakan ke definisi kolomnya.

## Referensi

- [React, Rendering Lists](https://react.dev/learn/rendering-lists)
- [TypeScript Handbook, Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [MDN, Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat)
- [Vite, Getting Started](https://vite.dev/guide/)
