---
title: "Membuat Tabel Dinamis di React dari Konfigurasi Kolom"
description: Satu komponen tabel untuk banyak halaman, dengan kolom, format, dan visibilitas yang ditentukan oleh data.
date: 2026-12-16
thumbnail: /blog/tabel-dinamis-dari-konfigurasi.webp
draft: true
---

Di dashboard admin, belasan halaman sering berisi tabel yang hampir sama. Daripada menyalin markup, jadikan kolom sebagai data.

## 1. Definisi kolom

```tsx
type Kolom<T> = {
  key: keyof T & string;
  label: string;
  render?: (value: T[keyof T], row: T) => React.ReactNode;
  align?: "left" | "right";
  hidden?: boolean;
};
```

## 2. Komponen

```tsx
export function Tabel<T extends { id: string | number }>({ kolom, data }: { kolom: Kolom<T>[]; data: T[] }) {
  const tampil = kolom.filter((k) => !k.hidden);

  return (
    <div style={{ overflowX: "auto" }}>
      <table>
        <thead>
          <tr>
            {tampil.map((k) => (
              <th key={k.key} style={{ textAlign: k.align }}>{k.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.length === 0 && (
            <tr><td colSpan={tampil.length}>Belum ada data.</td></tr>
          )}
          {data.map((row) => (
            <tr key={row.id}>
              {tampil.map((k) => (
                <td key={k.key} style={{ textAlign: k.align }}>
                  {k.render ? k.render(row[k.key], row) : String(row[k.key] ?? "-")}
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

## 3. Pemakaian

```tsx
const kolom: Kolom<Desa>[] = [
  { key: "nama", label: "Nama" },
  { key: "penduduk", label: "Penduduk", align: "right", render: (v) => Number(v).toLocaleString("id-ID") },
];

<Tabel kolom={kolom} data={desa} />;
```

## 4. Jika kolomnya datang dari API

Server cukup mengirim `key`, `label`, dan nama format. Fungsi `render` tetap di frontend, dipilih dari daftar yang dikenal:

```ts
const FORMAT = {
  angka: (v: unknown) => Number(v).toLocaleString("id-ID"),
  tanggal: (v: unknown) => new Date(String(v)).toLocaleDateString("id-ID"),
};
```

Jangan menjalankan kode atau HTML yang dikirim server sebagai format.

Jika butuh sorting, pagination, atau pemilihan baris, lanjutkan dengan TanStack Table. Definisi kolomnya tetap bisa dibangun dari data yang sama.
