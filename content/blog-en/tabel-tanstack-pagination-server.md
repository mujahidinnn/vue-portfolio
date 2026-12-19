---
title: "Tables with TanStack Table, Sorting, Search, and Server-Side Pagination"
description: Build a dashboard table whose data is paginated by the server, with debounced search and state that is easy to follow.
date: 2026-12-16
thumbnail: /blog/tabel-tanstack-pagination-server.webp
---

A dashboard table with thousands of rows should not be sent to the browser all at once. The server slices pages, sorts, and searches, and the browser only receives the rows on screen. The challenge sits in the frontend, where the page number, sort direction, keyword, loading status, and out-of-order responses all have to stay in sync.

In this tutorial you will build a product table with TanStack Table v9, with server-side sorting, debounced search, and pagination. TanStack Table is *headless*, which means it handles state and the row model without shipping any UI. The markup is entirely yours.

## Prerequisites

- Node.js LTS and npm.
- Understanding of `useState` and `useEffect` in React.
- TypeScript basics.

The examples here use the v9 API. If your project is still on v8 (`useReactTable` and `getCoreRowModel`), the function names differ, so check the version in `package.json` first.

## 1. Set up the project

```bash
npm create vite@latest tabel-server -- --template react-ts
cd tabel-server
npm install
npm install @tanstack/react-table@9
npm run dev
```

The commands above create a React project with TypeScript and install the React adapter for TanStack Table. The major version is written explicitly so the code in this tutorial keeps matching.

## 2. Build a fake "server"

So you can follow along without a backend, we write a function that behaves like an API. It takes parameters, waits a moment, then returns one page and the total count.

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

The order of operations matters and matches a database query. Filter first, then sort, then slice the page. `total` is computed after filtering but before slicing, because that number decides the page count. In a real API, also cap `pageSize` and allow only certain column names to be sorted.

## 3. Register features and columns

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

In v9 you register the features you use explicitly, so code you don't need doesn't get bundled. Without `rowSortingFeature`, for example, the sorting methods on columns are not available. `features` and `columns` sit outside the component so their references stay stable. A reference that changes on every render forces the table to recompute again and again.

## 4. Keep state in one place

```tsx
const [sorting, setSorting] = useState<SortingState>([]);
const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
const [cari, setCari] = useState("");
const q = useDebounce(cari, 400);
```

Sorting and pagination are held by React instead of being hidden inside the table, because both also become request parameters. `useDebounce` holds the search value until the user stops typing, so there is no request per letter.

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

Every time `value` changes, the cleanup function cancels the old timer and a new one starts. Only the last timer gets to finish.

## 5. Fetch data whenever a parameter changes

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

The `AbortController` part is often forgotten. Without it, a slow response for page 2 can arrive after the response for page 3 and overwrite it. With this cleanup, the old request is cancelled as soon as the parameters change. The old data is also not cleared while loading, so the table doesn't flicker. If your app already uses TanStack Query, this whole effect can be replaced with `useQuery`.

## 6. Turn on manual mode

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

`manualSorting` and `manualPagination` tell the table that the data it receives is already sorted and sliced. `rowCount` is used to compute the page count. When the sort order changes, the page goes back to the start. `enableMultiSort: false` keeps only one column active, matching our fake API.

## 7. Put the markup together

A sortable header is built as a `<button>` so it works with the keyboard. `column.getIsSorted()` returns `"asc"`, `"desc"`, or `false`, which is used for `aria-sort` and the visual indicator. `<table.FlexRender>` renders the `header` or `cell` definition, whether it is text or a function. The navigation buttons use `previousPage`, `nextPage`, `getCanPreviousPage`, and `getCanNextPage` so they disable themselves at the ends. All of that shows up in the full component below.

## Final component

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

Try typing `01` in the search box, sort by stock, then change pages. Notice that searching or sorting always takes you back to the first page.

## Common errors and how to fix them

**`useReactTable` is not found.** You installed v9 but copied a v8 example. Use `useTable` and `tableFeatures`.

**`getToggleSortingHandler` is missing from the column type.** `rowSortingFeature` has not been registered in `tableFeatures`.

**The page button is clicked but nothing changes.** `state.pagination` and `onPaginationChange` must be given as a pair.

**The table is empty on page 5 after searching.** `pageIndex` was not reset. Set it back to 0 in the search handler, as above.

**The first click on Stok sorts from the largest.** That is the default behavior for non-text columns. Add `sortDescFirst: false` to the column if you want ascending first.

## Summary

The key is how the work is divided. The server searches, sorts, and slices, React holds the parameters, and TanStack Table turns that state into headers, rows, and navigation. Add debounce, request cancellation, and page reset, and your table behaves sensibly. For data of only a few hundred rows, you can skip manual mode and use the sorting and pagination features in the browser.

## References

- [TanStack Table, documentation](https://tanstack.com/table/latest/docs/introduction)
- [MDN, AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController)
- [React, useEffect](https://react.dev/reference/react/useEffect)
- [Vite, Getting Started](https://vite.dev/guide/)
