---
title: "Ekspor Excel dan PDF dari Browser dengan ExcelJS dan jsPDF"
description: Membuat file .xlsx dan PDF bertabel langsung di browser tanpa endpoint khusus di server.
date: 2026-12-16
thumbnail: /blog/ekspor-excel-dan-pdf-di-browser.webp
draft: true
---

Jika data sudah ada di browser, file laporan bisa dibuat di sana juga. Keduanya dimuat dengan `import()` agar tidak membebani halaman pertama.

```bash
npm i exceljs file-saver jspdf jspdf-autotable
```

## 1. Excel

```ts
import { saveAs } from "file-saver";

type Baris = { nama: string; jumlah: number };

export async function eksporExcel(rows: Baris[]) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Laporan");

  sheet.columns = [
    { header: "Nama", key: "nama", width: 30 },
    { header: "Jumlah", key: "jumlah", width: 12 },
  ];
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    "laporan.xlsx",
  );
}
```

## 2. PDF

```ts
export async function eksporPdf(rows: Baris[]) {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF();

  doc.text("Laporan", 14, 16);
  autoTable(doc, {
    startY: 22,
    head: [["Nama", "Jumlah"]],
    body: rows.map((r) => [r.nama, r.jumlah]),
  });
  doc.save("laporan.pdf");
}
```

`autoTable` memecah tabel panjang ke beberapa halaman sendiri.

Untuk puluhan ribu baris, proses di browser bisa membuat halaman membeku. Pada ukuran itu, pindahkan ke Web Worker atau buat file di server.
