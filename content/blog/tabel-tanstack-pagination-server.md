---
title: "Tabel dengan TanStack Table: Sorting, Pencarian, dan Pagination dari Server"
description: Menyusun tabel dashboard yang datanya dipaginasi server, dengan pencarian yang ditunda dan state yang mudah diikuti.
date: 2026-12-16
thumbnail: /blog/tabel-tanstack-pagination-server.webp
draft: true
---

TanStack Table tidak membawa tampilan. Ia mengurus state dan baris, sedangkan markup sepenuhnya milik kita.

## 1. State di satu tempat

```tsx
const [sorting, setSorting] = useState<SortingState>([]);
const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
const [cari, setCari] = useState("");
const q = useDebounce(cari, 400);
```

`useDebounce` mencegah satu request per ketikan:

```ts
function useDebounce<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
```

## 2. Mode manual

Saat server yang mengurutkan dan memotong halaman, beri tahu tabel dengan `manualSorting` dan `manualPagination`.

```tsx
const table = useReactTable({
  data: hasil?.rows ?? [],
  columns,
  rowCount: hasil?.total ?? 0,
  state: { sorting, pagination },
  onSortingChange: setSorting,
  onPaginationChange: setPagination,
  manualSorting: true,
  manualPagination: true,
  getCoreRowModel: getCoreRowModel(),
});
```

`hasil` diambil dari API dengan `sorting`, `pagination`, dan `q` sebagai parameter. Kembalikan `pageIndex` ke 0 ketika kata pencarian berubah, supaya pengguna tidak berada di halaman yang sudah tidak ada.

## 3. Markup

```tsx
<table>
  <thead>
    {table.getHeaderGroups().map((hg) => (
      <tr key={hg.id}>
        {hg.headers.map((h) => (
          <th key={h.id}>
            <button type="button" onClick={h.column.getToggleSortingHandler()}>
              {flexRender(h.column.columnDef.header, h.getContext())}
            </button>
          </th>
        ))}
      </tr>
    ))}
  </thead>
  <tbody>
    {table.getRowModel().rows.map((row) => (
      <tr key={row.id}>
        {row.getVisibleCells().map((cell) => (
          <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
        ))}
      </tr>
    ))}
  </tbody>
</table>
```

Jika datanya hanya ratusan baris, lewati mode manual dan pakai `getSortedRowModel` serta `getPaginationRowModel` di browser.
