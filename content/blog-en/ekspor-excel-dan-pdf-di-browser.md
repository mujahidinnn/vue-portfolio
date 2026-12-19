---
title: "Export Excel and PDF from the Browser with ExcelJS and jsPDF"
description: Build .xlsx files and PDFs with tables right in the browser, without a dedicated endpoint on the server.
date: 2026-12-16
thumbnail: /blog/ekspor-excel-dan-pdf-di-browser.webp
---

Dashboard users often ask for a "Download report" button. If the data is already in the browser, you do not need a dedicated endpoint. Excel and PDF files can be assembled on the client side and downloaded right away.

In this tutorial you will build two export buttons. The Excel file has column widths, a bold frozen header, rupiah and date formats, and a total row with a formula. The PDF file has a title, a table that continues onto the next page automatically, and page numbers.

## Prerequisites

- Node.js LTS and npm.
- React basics, TypeScript, and `async`/`await`.

## 1. Set up the project

```bash
npm create vite@latest ekspor-laporan -- --template react-ts
cd ekspor-laporan
npm install
npm install exceljs file-saver jspdf jspdf-autotable
npm install -D @types/file-saver
npm run dev
```

`exceljs` creates `.xlsx` files, `jspdf` creates PDFs, `jspdf-autotable` adds table support, and `file-saver` triggers the download. The `@types/file-saver` package is needed because `file-saver` does not ship its own TypeScript types.

## 2. Prepare the data

```ts
// src/data.ts
export type Baris = { tanggal: string; produk: string; jumlah: number; harga: number };

export const penjualan: Baris[] = Array.from({ length: 80 }, (_, i) => ({
  tanggal: `2026-11-${String((i % 30) + 1).padStart(2, "0")}`,
  produk: ["Kopi Bubuk", "Teh Melati", "Gula Aren"][i % 3],
  jumlah: (i % 5) + 1,
  harga: [32000, 15000, 27500][i % 3],
}));
```

Eighty rows are enough to force the PDF onto another page, so you can confirm that the table header and page numbers work.

## 3. Build the Excel worksheet

```ts
const { default: ExcelJS } = await import("exceljs");
const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("Penjualan", {
  views: [{ state: "frozen", ySplit: 1 }],
});

sheet.columns = [
  { header: "Tanggal", key: "tanggal", width: 14, style: { numFmt: "dd/mm/yyyy" } },
  { header: "Produk", key: "produk", width: 28 },
  { header: "Jumlah", key: "jumlah", width: 10 },
  { header: "Harga", key: "harga", width: 16, style: { numFmt: '"Rp" #,##0' } },
  { header: "Subtotal", key: "subtotal", width: 18, style: { numFmt: '"Rp" #,##0' } },
];
```

`import()` loads ExcelJS only when the button is clicked, so the first page does not carry its size. A workbook holds one or more worksheets. The `views` option freezes the first row so the header stays visible while scrolling. The `columns` property writes the headers and also defines the `key` used to fill rows. `numFmt` only changes how a number is displayed, and the value stays a number.

## 4. Fill rows, formulas, and the total

```ts
rows.forEach((r, i) => {
  const n = i + 2;
  sheet.addRow({
    ...r,
    tanggal: new Date(r.tanggal),
    subtotal: { formula: `C${n}*D${n}`, result: r.jumlah * r.harga },
  });
});

const akhir = rows.length + 1;
const total = sheet.addRow({
  produk: "Total",
  subtotal: {
    formula: `SUM(E2:E${akhir})`,
    result: rows.reduce((s, r) => s + r.jumlah * r.harga, 0),
  },
});
total.font = { bold: true };
sheet.getRow(1).font = { bold: true };
sheet.autoFilter = `A1:E${akhir}`;
```

Send the right data types, not text that is already formatted. Dates go in as `Date` and numbers as `number`, so users can sort and sum in Excel. Data rows start at number 2 because number 1 is used by the header. For formulas, also include `result`. ExcelJS does not calculate formulas, and some file viewers only read the stored result. `autoFilter` stops before the total row so the total does not get filtered out.

## 5. Turn the workbook into a download

```ts
const buffer = await workbook.xlsx.writeBuffer();
saveAs(
  new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }),
  "penjualan.xlsx",
);
```

The browser has no direct access to the file system, so the workbook is written to an in-memory buffer, wrapped in a `Blob` with the `.xlsx` MIME type, and handed to `saveAs`.

## 6. Build a PDF with a table

```ts
const { jsPDF } = await import("jspdf");
const { autoTable } = await import("jspdf-autotable");
const doc = new jsPDF();

doc.setFontSize(14);
doc.text("Laporan Penjualan", 14, 16);

autoTable(doc, {
  startY: 22,
  head: [["Tanggal", "Produk", "Jumlah", "Harga"]],
  body: rows.map((r) => [r.tanggal, r.produk, r.jumlah, rupiah.format(r.harga)]),
  columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } },
});
```

The default `jsPDF` size is A4 portrait in millimeters, so `14, 16` means 14 mm from the left and 16 mm from the top. `autoTable` calculates column widths, breaks the table onto the next page, and repeats the header. Unlike Excel, a PDF is a display document, so numbers are formatted into text before they go in. If you need landscape paper, use `new jsPDF({ orientation: "landscape" })`.

## 7. Add page numbers

```ts
const halaman = doc.getNumberOfPages();
for (let i = 1; i <= halaman; i++) {
  doc.setPage(i);
  doc.setFontSize(9);
  doc.text(`Halaman ${i} dari ${halaman}`, 196, 290, { align: "right" });
}
doc.save("penjualan.pdf");
```

The page count is only known after the table has been drawn. That is why we loop through every page again with `setPage` and write the footer. The coordinates `196, 290` sit at the bottom right of A4 portrait.

## Final component

Put everything together in one export module.

```ts
// src/ekspor.ts
import { saveAs } from "file-saver";
import type { Baris } from "./data";

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export async function eksporExcel(rows: Baris[]) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Penjualan", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "Tanggal", key: "tanggal", width: 14, style: { numFmt: "dd/mm/yyyy" } },
    { header: "Produk", key: "produk", width: 28 },
    { header: "Jumlah", key: "jumlah", width: 10 },
    { header: "Harga", key: "harga", width: 16, style: { numFmt: '"Rp" #,##0' } },
    { header: "Subtotal", key: "subtotal", width: 18, style: { numFmt: '"Rp" #,##0' } },
  ];

  rows.forEach((r, i) => {
    const n = i + 2;
    sheet.addRow({
      ...r,
      tanggal: new Date(r.tanggal),
      subtotal: { formula: `C${n}*D${n}`, result: r.jumlah * r.harga },
    });
  });

  const akhir = rows.length + 1;
  const total = sheet.addRow({
    produk: "Total",
    subtotal: {
      formula: `SUM(E2:E${akhir})`,
      result: rows.reduce((s, r) => s + r.jumlah * r.harga, 0),
    },
  });
  total.font = { bold: true };
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = `A1:E${akhir}`;

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    "penjualan.xlsx",
  );
}

export async function eksporPdf(rows: Baris[]) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF();

  doc.setFontSize(14);
  doc.text("Laporan Penjualan", 14, 16);

  autoTable(doc, {
    startY: 22,
    head: [["Tanggal", "Produk", "Jumlah", "Harga"]],
    body: rows.map((r) => [r.tanggal, r.produk, r.jumlah, rupiah.format(r.harga)]),
    columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } },
  });

  const halaman = doc.getNumberOfPages();
  for (let i = 1; i <= halaman; i++) {
    doc.setPage(i);
    doc.setFontSize(9);
    doc.text(`Halaman ${i} dari ${halaman}`, 196, 290, { align: "right" });
  }
  doc.save("penjualan.pdf");
}
```

Then wire up the buttons, complete with a busy state and a failure message.

```tsx
// src/App.tsx
import { useState } from "react";
import { penjualan } from "./data";
import { eksporExcel, eksporPdf } from "./ekspor";

export default function App() {
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState("");

  async function jalankan(ekspor: typeof eksporExcel) {
    setSibuk(true);
    setGalat("");
    try {
      await ekspor(penjualan);
    } catch {
      setGalat("Ekspor gagal. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  }

  return (
    <main>
      <p>{penjualan.length} baris penjualan</p>
      <button disabled={sibuk} onClick={() => jalankan(eksporExcel)}>
        Unduh Excel
      </button>{" "}
      <button disabled={sibuk} onClick={() => jalankan(eksporPdf)}>
        Unduh PDF
      </button>
      {galat && <p role="alert">{galat}</p>}
    </main>
  );
}
```

The `try` also catches a failed `import()`, for example when the connection drops before the library finishes downloading.

## Common errors and how to fix them

**`doc.autoTable is not a function`.** That is the old style that relied on a plugin attaching itself to `jsPDF`. Call `autoTable(doc, options)` as shown above.

**Excel treats numbers as text.** You sent a string like `"Rp 32.000"`. Send a `number` and set `numFmt`.

**The file cannot be opened.** Make sure `writeBuffer()` is awaited before it is wrapped in a `Blob`.

**Some characters in the PDF turn into garbage.** The default jsPDF font only covers basic Latin characters. For other scripts, embed a TTF font that supports them.

**The page freezes with very large data.** The file is assembled on the main thread. Move it to a Web Worker or generate the file on the server.

## Summary

Use ExcelJS for data that will be processed further, so keep the original types. Use jsPDF with AutoTable for print-ready documents, so format the values first. Load both with `import()`, give the buttons a busy state, and handle failures. Remember that exporting in the browser can only include data the browser has already received. For a report of the whole database, let the server generate it.

## References

- [ExcelJS](https://github.com/exceljs/exceljs)
- [jsPDF](https://github.com/parallax/jsPDF)
- [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable)
- [FileSaver.js](https://github.com/eligrey/FileSaver.js)
