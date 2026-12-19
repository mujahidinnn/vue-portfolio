---
title: "Building a Dynamic Table in React from a Column Config"
description: One table component for many pages, with columns, formats, and visibility decided by data.
date: 2026-12-16
thumbnail: /blog/tabel-dinamis-dari-konfigurasi.webp
---

In an admin dashboard, a dozen pages often contain nearly the same table, such as a product list, a user list, and a transaction list. Only the columns, the way values are displayed, and the data source differ. If every page copies its own `<table>` markup, one small change (say, the message shown when there's no data) has to be repeated on every page.

In this tutorial you will build a single `Tabel` component driven by a column config. The component supports number and date formats, custom rendering per cell, hiding columns, an empty-data state, and column configs sent from the server. All of it without extra libraries.

## Prerequisites

- A Node.js LTS version supported by Vite and npm.
- Familiarity with React basics, meaning components, props, and `useState`.
- A little TypeScript, mainly `type`. The generics part is explained as we go.

## 1. Set up the project

```bash
npm create vite@latest tabel-dinamis -- --template react-ts
cd tabel-dinamis
npm install
npm run dev
```

The first command creates a React project with TypeScript. If Vite asks anything extra, just pick the default answers. Once `npm run dev` is running, open the local address shown in the terminal. We will only touch the `src` folder.

## 2. Prepare sample data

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

This data deliberately holds several kinds of values, namely text, plain numbers, money, and dates. There's also a stock of zero, so you can see later that the number `0` still shows up and isn't treated as empty. Dates are stored as `YYYY-MM-DD` strings, a form you commonly receive from an API.

## 3. Keep formats in one place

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

`Intl.NumberFormat` is already available in the browser, so no library is needed to format rupiah. The formatter object is created once outside the function because creating it is relatively expensive if repeated for every cell. The `timeZone: "UTC"` option matters. A date string without a time is read as midnight UTC, so in a negative time zone the date can move back by a day. The `NamaFormat` type makes TypeScript reject a typo in a format name right away.

## 4. Define the column shape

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

This is the heart of the tutorial. A column becomes plain data. `keyof T & string` means `key` must be one of the row's property names, so writing `"hargaa"` fails at compile time instead of quietly producing an empty column. There are two ways to control the display. `format` is for common cases and can be stored as a plain string. `render` is for when you need JSX, such as a badge or a button, and it receives the whole row so it can combine several values.

## 5. Build the table component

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

`<T extends { id: string | number }>` lets this component accept any kind of row as long as it has an `id`. That `id` is used as the React `key`, so state inside a row doesn't get mixed up when the data order changes. The priority for cell content is clear. `render` wins, then `format`, then plain text. The `caption` element and `scope="col"` help screen readers understand the table, while the `overflowX` wrapper keeps a wide table from breaking the layout on phones.

## 6. Let users hide columns

```tsx
const [sembunyi, setSembunyi] = useState<string[]>([]);

const kolomAktif = kolom.map((k) => ({ ...k, hidden: sembunyi.includes(k.key) }));

const toggle = (key: string) =>
  setSembunyi((lama) =>
    lama.includes(key) ? lama.filter((x) => x !== key) : [...lama, key],
  );
```

What goes into state is only the list of hidden `key`s, not a copy of the config. The original config stays the single source of truth, and `kolomAktif` is recomputed on every render. The `Tabel` component doesn't need to change at all, because it already respects the `hidden` property.

## 7. Accept config from the server

Sometimes the column layout is decided by the server, for example differing per user role. The server only needs to send plain data like this.

```ts
const dariServer = `[
  { "key": "nama", "label": "Nama" },
  { "key": "harga", "label": "Harga", "format": "rupiah", "align": "right" }
]`;
```

JSON can't carry functions, and that's actually a good thing. The server picks a format by name, while the formatting code stays in the frontend. Never run code or inject HTML sent by the server as a "format", because that opens an XSS hole. Since outside data isn't guaranteed to match the TypeScript types, check it before using it.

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

Columns with an unknown `key` are dropped, and an unknown format falls back to plain text. That way, a server newer than the frontend doesn't break the page. Keep in mind that hiding a column in the browser is not a security measure. Sensitive data must be filtered on the server before it's sent.

## Final component

`src/Tabel.tsx` is already complete in step 5. Now wire everything together in `App.tsx`.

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

Notice that this page is almost entirely config. For a user or transaction table, you only need to write a new column array and pass in the data. The `kolom` array sits outside the component because its content doesn't change between renders.

## Common errors and how to fix them

**`Type '"hargaa"' is not assignable to type ...`.** The `key` name doesn't exist in the row type. Fix the spelling or add the property to the type.

**The warning `Each child in a list should have a unique "key" prop`.** Usually because `id` is empty or duplicated in the data. Make sure every row has a unique `id`, and don't patch it with the array index.

**A cell shows `[object Object]`.** The column value is an object, for example `kategori: { nama }`. Give it `render: (row) => row.kategori.nama`.

**`Invalid Date` or `NaN` appears.** The format doesn't match the data, or the value is empty. Check the API response, then handle empty values in `render`.

**`'Kolom' is a type and must be imported using a type-only import`.** The Vite template enables `verbatimModuleSyntax`. Import types with `import { Tabel, type Kolom }` as in the example above.

## Summary

You've built a config-driven table. Columns are written as data, formats are collected in one object, custom display uses `render`, and config from the server is validated before use. If you later need sorting, pagination, or row selection, consider TanStack Table instead of adding everything yourself. The column array you wrote maps easily to its column definitions.

## References

- [React, Rendering Lists](https://react.dev/learn/rendering-lists)
- [TypeScript Handbook, Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [MDN, Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat)
- [Vite, Getting Started](https://vite.dev/guide/)
