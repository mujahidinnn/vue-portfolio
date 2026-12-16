---
title: "Tutorial TanStack Query: Ambil, Cache, dan Perbarui Data Server"
description: Query key, status loading dan error, mutation, serta menyegarkan data setelah berubah.
date: 2026-12-16
thumbnail: /blog/data-server-dengan-tanstack-query.webp
draft: true
---

Data dari server punya masalah sendiri: loading, error, cache, dan data basi. TanStack Query mengurusnya sehingga tidak perlu `useEffect` dan `useState` berulang.

## 1. Pasang

```bash
npm i @tanstack/react-query
```

```tsx
const client = new QueryClient();

<QueryClientProvider client={client}>
  <App />
</QueryClientProvider>;
```

## 2. Membaca data

```tsx
const { data, isPending, error } = useQuery({
  queryKey: ["produk", cari],
  queryFn: async ({ signal }) => {
    const res = await fetch(`/api/produk?q=${encodeURIComponent(cari)}`, { signal });
    if (!res.ok) throw new Error("Gagal memuat produk");
    return res.json() as Promise<Produk[]>;
  },
  staleTime: 30_000,
});
```

Semua yang memengaruhi hasil harus ada di `queryKey`. `fetch` tidak melempar error pada status 404 atau 500, jadi periksa `res.ok`.

## 3. Mengubah data

```tsx
const queryClient = useQueryClient();
const simpan = useMutation({
  mutationFn: async (produk: Produk) => {
    const res = await fetch("/api/produk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(produk),
    });
    if (!res.ok) throw new Error("Gagal menyimpan");
  },
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["produk"] }),
});
```

`invalidateQueries` menandai semua query berawalan `produk` sebagai basi lalu mengambil ulang yang sedang tampil.
