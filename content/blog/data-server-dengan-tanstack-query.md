---
title: "Tutorial TanStack Query, Ambil, Cache, dan Perbarui Data Server"
description: Query key, status loading dan error, mutation, serta menyegarkan data setelah berubah.
date: 2026-12-16
thumbnail: /blog/data-server-dengan-tanstack-query.webp
---

Data dari server berbeda dengan state biasa. Ia milik pihak lain, bisa basi kapan saja, butuh waktu untuk sampai, dan bisa gagal. Kalau semuanya diurus dengan `useEffect` dan `useState`, kamu akan menulis ulang logika loading, error, cache, dan pembatalan request di setiap halaman.

TanStack Query mengurus bagian itu. Di tutorial ini kamu akan membuat halaman daftar produk dengan pencarian, status loading dan error, form tambah produk, serta hapus produk. Setelah data berubah, daftar menyegarkan diri sendiri.

## Prasyarat

- Node.js versi LTS dan npm.
- Dasar React, TypeScript, dan `async`/`await`.
- TanStack Query versi 5.

## 1. Siapkan proyek

```bash
npm create vite@latest belajar-query -- --template react-ts
cd belajar-query
npm install
npm install @tanstack/react-query
npm run dev
```

Kita hanya butuh satu paket tambahan. TanStack Query tidak menggantikan `fetch` atau Axios. Ia mengatur kapan fungsi pengambil data dipanggil dan menyimpan hasilnya.

## 2. Buat API tiruan

```ts
// src/api.ts
export type Produk = { id: number; nama: string };

let db: Produk[] = [
  { id: 1, nama: "Kopi Bubuk" },
  { id: 2, nama: "Teh Melati" },
];
let idBerikut = 3;

const tunda = () => new Promise((selesai) => setTimeout(selesai, 500));

export async function daftarProduk(cari: string, signal?: AbortSignal) {
  await tunda();
  signal?.throwIfAborted();
  return db.filter((p) => p.nama.toLowerCase().includes(cari.toLowerCase()));
}

export async function tambahProduk(nama: string) {
  await tunda();
  if (nama.length < 3) throw new Error("Nama minimal 3 karakter");
  const baru = { id: idBerikut++, nama };
  db = [...db, baru];
  return baru;
}

export async function hapusProduk(id: number) {
  await tunda();
  db = db.filter((p) => p.id !== id);
}
```

Modul ini meniru server di memori, lengkap dengan jeda dan kemungkinan gagal, sehingga kamu bisa melihat semua status tanpa backend. Di aplikasi sungguhan, isinya diganti panggilan HTTP. Ingat bahwa `fetch` tidak melempar error untuk status 404 atau 500, padahal TanStack Query baru menganggap gagal jika fungsimu melempar.

```ts
async function daftarProdukHttp(cari: string, signal: AbortSignal): Promise<Produk[]> {
  const res = await fetch(`/api/produk?q=${encodeURIComponent(cari)}`, { signal });
  if (!res.ok) throw new Error(`Gagal memuat produk (${res.status})`);
  return res.json();
}
```

## 3. Pasang QueryClientProvider

```tsx
// src/main.tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
```

`QueryClient` adalah tempat cache disimpan, dan provider membuatnya bisa diakses dari komponen mana pun. Buat instance di luar komponen. Kalau dibuat di dalam body komponen, cache akan hilang setiap render.

## 4. Baca data dengan useQuery

```tsx
const { data, isPending, isError, error, isFetching } = useQuery({
  queryKey: ["produk", cari],
  queryFn: ({ signal }) => daftarProduk(cari, signal),
  staleTime: 30_000,
  placeholderData: keepPreviousData,
});
```

`queryKey` adalah alamat data di cache. Semua hal yang memengaruhi hasil harus ada di sana, karena `["produk", "kopi"]` dan `["produk", "teh"]` disimpan terpisah. `queryFn` menerima `signal`, jadi request yang sudah tidak dibutuhkan bisa dibatalkan.

`staleTime` menyatakan berapa lama data dianggap segar. Nilai bawaannya `0`, sehingga data langsung dianggap basi dan diambil ulang saat komponen dipasang lagi atau jendela kembali fokus. `keepPreviousData` mempertahankan hasil lama selama kata kunci baru dimuat, jadi daftar tidak berkedip kosong.

Bedakan dua status ini. `isPending` berarti belum ada data sama sekali, sedangkan `isFetching` berarti ada request yang berjalan, termasuk penyegaran di belakang layar.

## 5. Ubah data dengan useMutation

```tsx
const queryClient = useQueryClient();

const tambah = useMutation({
  mutationFn: tambahProduk,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["produk"] }),
});
```

Query dipakai untuk membaca, mutation untuk mengubah. Mutation tidak berjalan sendiri; kamu memanggilnya lewat `tambah.mutate(nama)`. Setelah sukses, `invalidateQueries` menandai semua query berawalan `produk` sebagai basi dan mengambil ulang yang sedang tampil. Karena promisenya dikembalikan dari `onSuccess`, `tambah.isPending` tetap `true` sampai daftar baru selesai dimuat, sehingga pengguna tidak melihat tombol aktif dengan data lama.

## 6. Tampilkan proses hapus

```tsx
const hapus = useMutation({
  mutationFn: hapusProduk,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["produk"] }),
});

<button disabled={hapus.isPending && hapus.variables === p.id} onClick={() => hapus.mutate(p.id)}>
  Hapus
</button>;
```

`variables` berisi argumen dari pemanggilan `mutate` terakhir. Dengan membandingkannya ke `p.id`, hanya tombol pada baris yang sedang dihapus yang dinonaktifkan. Cara ini cukup untuk kebanyakan kasus dan lebih sederhana daripada *optimistic update*, yang harus mengembalikan cache kalau server menolak.

## Komponen akhir

```tsx
// src/App.tsx
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { daftarProduk, hapusProduk, tambahProduk } from "./api";

export default function App() {
  const [cari, setCari] = useState("");
  const [nama, setNama] = useState("");
  const queryClient = useQueryClient();
  const segarkan = () => queryClient.invalidateQueries({ queryKey: ["produk"] });

  const { data, isPending, isError, error, isFetching, refetch } = useQuery({
    queryKey: ["produk", cari],
    queryFn: ({ signal }) => daftarProduk(cari, signal),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const tambah = useMutation({ mutationFn: tambahProduk, onSuccess: segarkan });
  const hapus = useMutation({ mutationFn: hapusProduk, onSuccess: segarkan });

  return (
    <main>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          tambah.mutate(nama.trim(), { onSuccess: () => setNama("") });
        }}
      >
        <label>
          Produk baru <input value={nama} onChange={(e) => setNama(e.target.value)} />
        </label>
        <button disabled={tambah.isPending}>{tambah.isPending ? "Menyimpan..." : "Tambah"}</button>
        {tambah.isError && <p role="alert">{tambah.error.message}</p>}
      </form>

      <label>
        Cari <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} />
      </label>
      {isFetching && <span role="status"> Menyegarkan...</span>}

      {isError && (
        <p role="alert">
          {error.message} <button onClick={() => refetch()}>Coba lagi</button>
        </p>
      )}

      {isPending ? (
        <p>Memuat...</p>
      ) : (
        <ul>
          {data?.map((p) => (
            <li key={p.id}>
              {p.nama}{" "}
              <button
                disabled={hapus.isPending && hapus.variables === p.id}
                onClick={() => hapus.mutate(p.id)}
              >
                Hapus
              </button>
            </li>
          ))}
          {data?.length === 0 && <li>Tidak ada produk.</li>}
        </ul>
      )}
    </main>
  );
}
```

Coba tambah produk dengan nama dua huruf untuk melihat pesan error, lalu ketik ulang kata pencarian yang pernah kamu pakai. Hasilnya langsung muncul dari cache. Satu hal lagi. `onSuccess` yang dioper ke `mutate` dipakai untuk urusan tampilan (mengosongkan input), sedangkan yang di `useMutation` untuk urusan data.

## Error umum dan cara memperbaikinya

**`No QueryClient set, use QueryClientProvider to set one`.** Komponen yang memakai hook berada di luar provider. Bungkus di `main.tsx`.

**Hasil pencarian tidak berubah.** Variabel `cari` lupa dimasukkan ke `queryKey`, sehingga semua pencarian berbagi satu cache.

**Halaman error muncul terlambat.** Secara bawaan, query yang gagal di browser dicoba ulang tiga kali dengan jeda yang makin panjang. Atur `retry: false` atau jumlah yang lebih kecil bila perlu.

**Request terasa berulang-ulang.** Itu akibat `staleTime: 0` dan penyegaran saat jendela fokus. Naikkan `staleTime` sesuai seberapa sering datanya berubah.

**`cacheTime`, `isLoading`, atau `keepPreviousData: true` tidak berperilaku seperti contoh lama.** Di v5, `cacheTime` menjadi `gcTime`, status tanpa data memakai `isPending`, dan `keepPreviousData` menjadi nilai untuk `placeholderData`.

**Data tidak segar setelah menyimpan.** Awalan key yang diinvalidasi tidak cocok, misalnya `["products"]` padahal query memakai `["produk"]`. Simpan key di satu tempat jika sudah banyak.

## Ringkasan

`useQuery` membaca dan menyimpan data berdasarkan key, `useMutation` mengubahnya, dan `invalidateQueries` menghubungkan keduanya. Atur `staleTime` dengan sadar, lempar error saat respons gagal, dan bedakan `isPending` dari `isFetching`. Sisanya, termasuk deduplikasi dan cache, sudah ditangani library.

## Referensi

- [TanStack Query, Overview](https://tanstack.com/query/latest/docs/framework/react/overview)
- [TanStack Query, Query Keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys)
- [TanStack Query, Mutations](https://tanstack.com/query/latest/docs/framework/react/guides/mutations)
- [TanStack Query, Important Defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults)
