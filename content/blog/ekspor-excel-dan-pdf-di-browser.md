---
title: "Ekspor Excel dan PDF dari Browser dengan ExcelJS dan jsPDF"
description: Membuat file .xlsx dan PDF bertabel langsung di browser tanpa endpoint khusus di server.
date: 2026-12-16
thumbnail: /blog/ekspor-excel-dan-pdf-di-browser.webp
---

Pengguna dashboard sering meminta tombol "Unduh laporan". Kalau datanya sudah ada di browser, kamu tidak perlu membuat endpoint khusus: file Excel dan PDF bisa dirakit langsung di sisi klien lalu diunduh.

Di tutorial ini kamu akan membuat dua tombol ekspor. File Excel-nya punya lebar kolom, header tebal yang membeku, format rupiah dan tanggal, serta baris total dengan rumus. File PDF-nya berisi judul, tabel yang otomatis berlanjut ke halaman berikutnya, dan nomor halaman.

## Prasyarat

- Node.js versi LTS dan npm.
- Dasar React, TypeScript, dan `async`/`await`.

## 1. Siapkan proyek

```bash
npm create vite@latest ekspor-laporan -- --template react-ts
cd ekspor-laporan
npm install
npm install exceljs file-saver jspdf jspdf-autotable
npm install -D @types/file-saver
npm run dev
```

`exceljs` membuat file `.xlsx`, `jspdf` membuat PDF, `jspdf-autotable` menambahkan kemampuan tabel, dan `file-saver` memicu unduhan. Paket `@types/file-saver` dibutuhkan karena `file-saver` tidak membawa tipe TypeScript sendiri.

## 2. Siapkan data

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

Delapan puluh baris sudah cukup untuk memaksa PDF pindah halaman, sehingga kamu bisa memastikan header tabel dan nomor halaman bekerja.

## 3. Susun worksheet Excel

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

`import()` memuat ExcelJS hanya saat tombol diklik, sehingga halaman pertama tidak ikut menanggung ukurannya. Workbook berisi satu atau beberapa worksheet. Opsi `views` membekukan baris pertama agar header tetap terlihat saat digulir. Properti `columns` sekaligus menulis header dan menentukan `key` untuk mengisi baris. `numFmt` hanya mengubah cara angka ditampilkan, nilainya tetap angka.

## 4. Isi baris, rumus, dan total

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

Kirim tipe data yang benar, bukan teks yang sudah diformat. Tanggal dikirim sebagai `Date` dan angka sebagai `number`, supaya pengguna bisa mengurutkan dan menjumlahkan di Excel. Baris data dimulai dari nomor 2 karena nomor 1 dipakai header. Untuk rumus, sertakan juga `result`: ExcelJS tidak menghitung rumus, dan sebagian penampil file hanya membaca hasil yang tersimpan. `autoFilter` berhenti sebelum baris total supaya total tidak ikut tersaring.

## 5. Ubah workbook menjadi unduhan

```ts
const buffer = await workbook.xlsx.writeBuffer();
saveAs(
  new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }),
  "penjualan.xlsx",
);
```

Di browser tidak ada akses langsung ke sistem file, jadi workbook ditulis ke buffer di memori, dibungkus `Blob` dengan MIME type `.xlsx`, lalu diserahkan ke `saveAs`.

## 6. Buat PDF bertabel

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

Ukuran bawaan `jsPDF` adalah A4 potret dengan satuan milimeter, jadi `14, 16` berarti 14 mm dari kiri dan 16 mm dari atas. `autoTable` menghitung lebar kolom, memecah tabel ke halaman berikutnya, dan mengulang header. Berbeda dengan Excel, PDF adalah dokumen tampilan, sehingga angka diformat menjadi teks sebelum dimasukkan. Kalau butuh kertas mendatar, pakai `new jsPDF({ orientation: "landscape" })`.

## 7. Tambahkan nomor halaman

```ts
const halaman = doc.getNumberOfPages();
for (let i = 1; i <= halaman; i++) {
  doc.setPage(i);
  doc.setFontSize(9);
  doc.text(`Halaman ${i} dari ${halaman}`, 196, 290, { align: "right" });
}
doc.save("penjualan.pdf");
```

Jumlah halaman baru diketahui setelah tabel selesai digambar. Karena itu, kita berkeliling lagi ke setiap halaman dengan `setPage` lalu menulis footer. Koordinat `196, 290` berada di kanan bawah A4 potret.

## Komponen akhir

Gabungkan semuanya dalam satu modul ekspor.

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

Lalu pasang tombolnya, lengkap dengan status sibuk dan pesan gagal.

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

`try` juga menangkap kegagalan `import()`, misalnya saat koneksi putus ketika library belum sempat diunduh.

## Error umum dan cara memperbaikinya

**`doc.autoTable is not a function`.** Itu gaya lama yang mengandalkan plugin menempel ke `jsPDF`. Panggil `autoTable(doc, options)` seperti di atas.

**Excel menganggap angka sebagai teks.** Kamu mengirim string seperti `"Rp 32.000"`. Kirim `number` dan atur `numFmt`.

**File tidak bisa dibuka.** Pastikan `writeBuffer()` diberi `await` sebelum dibungkus `Blob`.

**Karakter tertentu di PDF menjadi acak.** Font bawaan jsPDF hanya mencakup karakter Latin dasar. Untuk aksara lain, sematkan font TTF yang mendukungnya.

**Halaman membeku saat data sangat besar.** Perakitan file berjalan di main thread. Pindahkan ke Web Worker atau buat file di server.

## Ringkasan

ExcelJS dipakai untuk data yang akan diolah lagi, jadi pertahankan tipe aslinya. jsPDF dengan AutoTable dipakai untuk dokumen siap cetak, jadi format nilainya lebih dulu. Muat keduanya dengan `import()`, beri status sibuk pada tombol, dan tangani kegagalannya. Ingat bahwa ekspor di browser hanya bisa memuat data yang sudah diterima browser; untuk laporan seluruh database, biarkan server yang membuatnya.

## Referensi

- [ExcelJS](https://github.com/exceljs/exceljs)
- [jsPDF](https://github.com/parallax/jsPDF)
- [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable)
- [FileSaver.js](https://github.com/eligrey/FileSaver.js)
