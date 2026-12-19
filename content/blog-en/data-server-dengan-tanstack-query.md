---
title: "TanStack Query Tutorial, Fetch, Cache, and Update Server Data"
description: Query keys, loading and error status, mutations, and refreshing data after it changes.
date: 2026-12-16
thumbnail: /blog/data-server-dengan-tanstack-query.webp
---

Data from a server is different from ordinary state. It belongs to someone else, it can go stale at any moment, it takes time to arrive, and it can fail. If you handle all of it with `useEffect` and `useState`, you will rewrite the logic for loading, errors, caching, and request cancellation on every page.

TanStack Query takes care of that part. In this tutorial you will build a product list page with search, loading and error status, a form to add products, and product deletion. After the data changes, the list refreshes itself.

## Prerequisites

- Node.js LTS and npm.
- React, TypeScript, and `async`/`await` basics.
- TanStack Query version 5.

## 1. Set up the project

```bash
npm create vite@latest belajar-query -- --template react-ts
cd belajar-query
npm install
npm install @tanstack/react-query
npm run dev
```

We only need one extra package. TanStack Query doesn't replace `fetch` or Axios. It manages when the data-fetching function is called and stores the result.

## 2. Build a fake API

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

This module imitates a server in memory, complete with delays and the possibility of failure, so you can see every status without a backend. In a real app, its contents are replaced with HTTP calls. Remember that `fetch` doesn't throw an error for a 404 or 500 status, while TanStack Query only treats a request as failed if your function throws.

```ts
async function daftarProdukHttp(cari: string, signal: AbortSignal): Promise<Produk[]> {
  const res = await fetch(`/api/produk?q=${encodeURIComponent(cari)}`, { signal });
  if (!res.ok) throw new Error(`Gagal memuat produk (${res.status})`);
  return res.json();
}
```

## 3. Add QueryClientProvider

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

`QueryClient` is where the cache is stored, and the provider makes it reachable from any component. Create the instance outside the component. If it is created inside the component body, the cache is lost on every render.

## 4. Read data with useQuery

```tsx
const { data, isPending, isError, error, isFetching } = useQuery({
  queryKey: ["produk", cari],
  queryFn: ({ signal }) => daftarProduk(cari, signal),
  staleTime: 30_000,
  placeholderData: keepPreviousData,
});
```

`queryKey` is the address of the data in the cache. Everything that affects the result must be in it, because `["produk", "kopi"]` and `["produk", "teh"]` are stored separately. `queryFn` receives `signal`, so a request that is no longer needed can be cancelled.

`staleTime` says how long the data counts as fresh. The default is `0`, so data is considered stale right away and is fetched again when the component mounts again or the window regains focus. `keepPreviousData` keeps the old result while the new keyword loads, so the list doesn't flash empty.

Tell these two statuses apart. `isPending` means there is no data at all yet, while `isFetching` means a request is running, including a background refresh.

## 5. Change data with useMutation

```tsx
const queryClient = useQueryClient();

const tambah = useMutation({
  mutationFn: tambahProduk,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["produk"] }),
});
```

A query is for reading and a mutation is for changing. A mutation doesn't run by itself, you call it through `tambah.mutate(nama)`. After success, `invalidateQueries` marks every query starting with `produk` as stale and fetches again the ones currently on screen. Because the promise is returned from `onSuccess`, `tambah.isPending` stays `true` until the new list finishes loading, so the user never sees an active button with old data.

## 6. Show the delete in progress

```tsx
const hapus = useMutation({
  mutationFn: hapusProduk,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ["produk"] }),
});

<button disabled={hapus.isPending && hapus.variables === p.id} onClick={() => hapus.mutate(p.id)}>
  Hapus
</button>;
```

`variables` holds the argument from the latest `mutate` call. By comparing it to `p.id`, only the button on the row being deleted is disabled. This is enough for most cases and simpler than an *optimistic update*, which has to roll back the cache if the server rejects the change.

## Final component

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

Try adding a product with a two-letter name to see the error message, then retype a search word you used before. The result appears instantly from the cache. One more thing. The `onSuccess` passed to `mutate` is used for UI concerns (clearing the input), while the one in `useMutation` is for data concerns.

## Common errors and how to fix them

**`No QueryClient set, use QueryClientProvider to set one`.** The component using the hook sits outside the provider. Wrap it in `main.tsx`.

**Search results don't change.** The `cari` variable was left out of `queryKey`, so all searches share one cache.

**The error page appears late.** By default, a failed query in the browser is retried three times with increasingly longer delays. Set `retry: false` or a smaller number if needed.

**Requests feel repetitive.** That comes from `staleTime: 0` and the refresh on window focus. Raise `staleTime` according to how often the data changes.

**`cacheTime`, `isLoading`, or `keepPreviousData: true` don't behave like the old examples.** In v5, `cacheTime` became `gcTime`, the status without data uses `isPending`, and `keepPreviousData` became a value for `placeholderData`.

**Data isn't fresh after saving.** The key prefix being invalidated doesn't match, for example `["products"]` when the query uses `["produk"]`. Keep the keys in one place once there are many.

## Summary

`useQuery` reads and stores data by key, `useMutation` changes it, and `invalidateQueries` connects the two. Set `staleTime` deliberately, throw an error when a response fails, and tell `isPending` apart from `isFetching`. The rest, including deduplication and caching, is handled by the library.

## References

- [TanStack Query, Overview](https://tanstack.com/query/latest/docs/framework/react/overview)
- [TanStack Query, Query Keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys)
- [TanStack Query, Mutations](https://tanstack.com/query/latest/docs/framework/react/guides/mutations)
- [TanStack Query, Important Defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults)
