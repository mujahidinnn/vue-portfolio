---
title: "Tabel dengan TanStack Table, Sorting, Pencarian, dan Pagination dari Server"
description: Menyusun tabel dashboard yang datanya dipaginasi server, dengan pencarian yang ditunda dan state yang mudah diikuti.
date: 2026-12-16
thumbnail: /blog/tabel-tanstack-pagination-server.webp
---

Tabel dashboard yang berisi ribuan baris tidak sebaiknya dikirim sekaligus ke browser. Server yang memotong halaman, mengurutkan, dan mencari, lalu browser hanya menerima baris yang tampil. Tantangannya ada di frontend, yaitu nomor halaman, arah urutan, kata kunci, status memuat, dan respons yang datang tidak berurutan harus tetap sinkron.

Di tutorial ini kamu akan membuat tabel produk dengan TanStack Table v9, yaitu sorting dari server, pencarian yang ditunda, dan pagination. TanStack Table bersifat *headless*, artinya ia mengurus state dan model baris tanpa membawa tampilan. Markup sepenuhnya milik kamu.

## Prasyarat

- Node.js versi LTS dan npm.
- Paham `useState` dan `useEffect` di React.
- Dasar TypeScript.

Contoh di sini memakai API v9. Kalau proyekmu masih v8 (`useReactTable` dan `getCoreRowModel`), nama fungsinya berbeda, jadi cek versi di `package.json` dulu.

## 1. Siapkan proyek

```bash
npm create vite@latest tabel-server -- --template react-ts
cd tabel-server
npm install
npm install @tanstack/react-table@9
npm run dev
```

Perintah di atas membuat proyek React dengan TypeScript dan memasang adapter React untuk TanStack Table. Versi mayornya ditulis eksplisit supaya kode tutorial ini tetap cocok.

## 2. Buat "server" tiruan

Supaya bisa diikuti tanpa backend, kita tulis fungsi yang berperilaku seperti API, yaitu menerima parameter, menunggu sebentar, lalu mengembalikan satu halaman dan jumlah total.

```ts
// src/api.ts
export type Produk = { id: number; nama: string; stok: number };

export type Params = {
  pageIndex: number;
  pageSize: number;
  urut?: { id: string; desc: boolean };
  q: string;
};

const semua: Produk[] = Array.from({ length: 137 }, (_, i) => ({
  id: i + 1,
  nama: `Produk ${String(i + 1).padStart(3, "0")}`,
  stok: (i * 37) % 100,
}));

export async function ambilProduk(
  { pageIndex, pageSize, urut, q }: Params,
  signal?: AbortSignal,
): Promise<{ rows: Produk[]; total: number }> {
  await new Promise((selesai) => setTimeout(selesai, 300));
  signal?.throwIfAborted();

  const hasil = semua.filter((p) => p.nama.toLowerCase().includes(q.toLowerCase()));

  if (urut) {
    const key = urut.id as keyof Produk;
    const arah = urut.desc ? -1 : 1;
    hasil.sort((a, b) => (a[key] < b[key] ? -arah : a[key] > b[key] ? arah : 0));
  }

  const awal = pageIndex * pageSize;
  return { rows: hasil.slice(awal, awal + pageSize), total: hasil.length };
}
```

Urutan operasinya penting dan sama dengan query database, yaitu saring dulu, urutkan, baru potong halaman. `total` dihitung setelah penyaringan tetapi sebelum pemotongan, karena angka itulah yang menentukan jumlah halaman. Di API sungguhan, batasi juga `pageSize` dan izinkan hanya nama kolom tertentu untuk diurutkan.

## 3. Daftarkan fitur dan kolom

```tsx
const features = tableFeatures({ rowSortingFeature, rowPaginationFeature });

const helper = createColumnHelper<typeof features, Produk>();
const columns = helper.columns([
  helper.accessor("nama", { header: "Nama" }),
  helper.accessor("stok", {
    header: "Stok",
    cell: (info) => info.getValue().toLocaleString("id-ID"),
  }),
]);
```

Di v9 kamu mendaftarkan fitur yang dipakai secara eksplisit, sehingga kode yang tidak dibutuhkan tidak ikut terbawa. Tanpa `rowSortingFeature`, misalnya, method sorting pada kolom tidak tersedia. `features` dan `columns` diletakkan di luar komponen agar referensinya stabil. Referensi yang berubah tiap render memaksa tabel menghitung ulang terus.

## 4. Simpan state di satu tempat

```tsx
const [sorting, setSorting] = useState<SortingState>([]);
const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
const [cari, setCari] = useState("");
const q = useDebounce(cari, 400);
```

Sorting dan pagination dipegang React, bukan disembunyikan di dalam tabel, karena keduanya juga menjadi parameter request. `useDebounce` menahan nilai pencarian sampai pengguna berhenti mengetik, sehingga tidak ada satu request per huruf.

```ts
// src/useDebounce.ts
import { useEffect, useState } from "react";

export function useDebounce<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
```

Setiap kali `value` berubah, timer lama dibatalkan oleh fungsi cleanup dan timer baru dimulai. Hanya timer terakhir yang sempat selesai.

## 5. Ambil data setiap parameter berubah

```tsx
const [hasil, setHasil] = useState({ rows: [] as Produk[], total: 0 });
const [memuat, setMemuat] = useState(true);
const [galat, setGalat] = useState("");

useEffect(() => {
  const ac = new AbortController();
  setMemuat(true);
  setGalat("");

  ambilProduk({ ...pagination, urut: sorting[0], q }, ac.signal)
    .then((data) => {
      setHasil(data);
      setMemuat(false);
    })
    .catch(() => {
      if (ac.signal.aborted) return;
      setGalat("Gagal memuat data.");
      setMemuat(false);
    });

  return () => ac.abort();
}, [pagination, sorting, q]);
```

Bagian `AbortController` sering dilupakan. Tanpanya, respons halaman 2 yang lambat bisa tiba setelah respons halaman 3 dan menimpanya. Dengan cleanup ini, request lama dibatalkan begitu parameternya berubah. Data lama juga tidak dikosongkan saat memuat, jadi tabel tidak berkedip. Jika aplikasimu sudah memakai TanStack Query, seluruh efek ini bisa diganti dengan `useQuery`.

## 6. Aktifkan mode manual

```tsx
const table = useTable({
  features,
  columns,
  data: hasil.rows,
  rowCount: hasil.total,
  state: { sorting, pagination },
  onSortingChange: (updater) => {
    setSorting(updater);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  },
  onPaginationChange: setPagination,
  manualSorting: true,
  manualPagination: true,
  enableMultiSort: false,
});
```

`manualSorting` dan `manualPagination` memberi tahu tabel bahwa data yang diterimanya sudah diurutkan dan dipotong. `rowCount` dipakai untuk menghitung jumlah halaman. Saat urutan berubah, halaman dikembalikan ke awal. `enableMultiSort: false` menjaga agar hanya satu kolom yang aktif, sesuai dengan API tiruan kita.

## 7. Susun markup

Header yang bisa diurutkan dibuat sebagai `<button>` agar bisa dipakai dengan keyboard. `column.getIsSorted()` mengembalikan `"asc"`, `"desc"`, atau `false`, yang dipakai untuk `aria-sort` dan indikator visual. `<table.FlexRender>` merender definisi `header` atau `cell`, baik berupa teks maupun fungsi. Tombol navigasi memakai `previousPage`, `nextPage`, serta `getCanPreviousPage` dan `getCanNextPage` supaya otomatis nonaktif di ujung. Semua itu terlihat di komponen lengkap berikut.

## Komponen akhir

```tsx
// src/App.tsx
import { useEffect, useState } from "react";
import {
  createColumnHelper,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type PaginationState,
  type SortingState,
} from "@tanstack/react-table";
import { ambilProduk, type Produk } from "./api";
import { useDebounce } from "./useDebounce";

const features = tableFeatures({ rowSortingFeature, rowPaginationFeature });

const helper = createColumnHelper<typeof features, Produk>();
const columns = helper.columns([
  helper.accessor("nama", { header: "Nama" }),
  helper.accessor("stok", {
    header: "Stok",
    cell: (info) => info.getValue().toLocaleString("id-ID"),
  }),
]);

export default function App() {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [cari, setCari] = useState("");
  const q = useDebounce(cari, 400);

  const [hasil, setHasil] = useState({ rows: [] as Produk[], total: 0 });
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    const ac = new AbortController();
    setMemuat(true);
    setGalat("");

    ambilProduk({ ...pagination, urut: sorting[0], q }, ac.signal)
      .then((data) => {
        setHasil(data);
        setMemuat(false);
      })
      .catch(() => {
        if (ac.signal.aborted) return;
        setGalat("Gagal memuat data.");
        setMemuat(false);
      });

    return () => ac.abort();
  }, [pagination, sorting, q]);

  const table = useTable({
    features,
    columns,
    data: hasil.rows,
    rowCount: hasil.total,
    state: { sorting, pagination },
    onSortingChange: (updater) => {
      setSorting(updater);
      setPagination((p) => ({ ...p, pageIndex: 0 }));
    },
    onPaginationChange: setPagination,
    manualSorting: true,
    manualPagination: true,
    enableMultiSort: false,
  });

  return (
    <main>
      <label>
        Cari produk{" "}
        <input
          type="search"
          value={cari}
          onChange={(e) => {
            setCari(e.target.value);
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
        />
      </label>

      {galat && <p role="alert">{galat}</p>}

      <table aria-busy={memuat}>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const urut = h.column.getIsSorted();
                return (
                  <th
                    key={h.id}
                    aria-sort={urut === "asc" ? "ascending" : urut === "desc" ? "descending" : "none"}
                  >
                    <button type="button" onClick={h.column.getToggleSortingHandler()}>
                      <table.FlexRender header={h} />
                      {urut === "asc" ? " ↑" : urut === "desc" ? " ↓" : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {!memuat && hasil.rows.length === 0 && (
            <tr>
              <td colSpan={columns.length}>Tidak ada hasil.</td>
            </tr>
          )}
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getAllCells().map((cell) => (
                <td key={cell.id}>
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <p>
        <button type="button" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
          Sebelumnya
        </button>{" "}
        Halaman {pagination.pageIndex + 1} dari {Math.max(table.getPageCount(), 1)}{" "}
        <button type="button" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
          Berikutnya
        </button>{" "}
        <select
          aria-label="Baris per halaman"
          value={pagination.pageSize}
          onChange={(e) => setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}
        >
          {[10, 25, 50].map((n) => (
            <option key={n} value={n}>
              {n} baris
            </option>
          ))}
        </select>
        {memuat && " Memuat..."}
      </p>
    </main>
  );
}
```

Coba ketik `01` di kotak pencarian, urutkan berdasarkan stok, lalu pindah halaman. Perhatikan bahwa mencari atau mengurutkan selalu membawa kamu kembali ke halaman pertama.

## Error umum dan cara memperbaikinya

**`useReactTable` tidak ditemukan.** Kamu memasang v9 tetapi menyalin contoh v8. Pakai `useTable` dan `tableFeatures`.

**`getToggleSortingHandler` tidak ada di tipe kolom.** `rowSortingFeature` belum didaftarkan di `tableFeatures`.

**Tombol halaman diklik tetapi tidak berubah.** `state.pagination` dan `onPaginationChange` harus diberikan berpasangan.

**Tabel kosong di halaman 5 setelah mencari.** `pageIndex` tidak direset. Kembalikan ke 0 di handler pencarian, seperti di atas.

**Klik pertama pada Stok mengurutkan dari yang terbesar.** Itu perilaku bawaan untuk kolom non-teks. Tambahkan `sortDescFirst: false` pada kolom jika ingin naik dulu.

## Ringkasan

Kuncinya ada pada pembagian tugas, yaitu server mencari, mengurutkan, dan memotong; React memegang parameternya; TanStack Table menerjemahkan state itu menjadi header, baris, dan navigasi. Tambahkan debounce, pembatalan request, dan reset halaman, maka tabelmu berperilaku wajar. Untuk data yang hanya ratusan baris, kamu boleh melewati mode manual dan memakai fitur sorting serta pagination di browser.

## Referensi

- [TanStack Table, dokumentasi](https://tanstack.com/table/latest/docs/introduction)
- [MDN, AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController)
- [React, useEffect](https://react.dev/reference/react/useEffect)
- [Vite, Getting Started](https://vite.dev/guide/)
