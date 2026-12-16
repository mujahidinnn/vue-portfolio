---
title: "Grafik di React dengan ApexCharts: Konfigurasi yang Sering Dipakai"
description: Memasang react-apexcharts, menyusun options dan series, serta menangani data kosong dan layar kecil.
date: 2026-12-16
thumbnail: /blog/grafik-apexcharts-di-react.webp
draft: true
---

ApexCharts memisahkan dua hal: `series` berisi angka, `options` berisi tampilan.

```bash
npm i apexcharts react-apexcharts
```

## 1. Diagram lingkaran

```tsx
import Chart from "react-apexcharts";

export function Komposisi({ data }: { data: { nama: string; jumlah: number }[] }) {
  if (!data.some((d) => d.jumlah > 0)) return <p>Belum ada data.</p>;

  return (
    <Chart
      type="pie"
      height={320}
      series={data.map((d) => d.jumlah)}
      options={{
        labels: data.map((d) => d.nama),
        legend: { position: "bottom" },
        responsive: [{ breakpoint: 640, options: { chart: { height: 260 } } }],
      }}
    />
  );
}
```

Pada pie, `series` berupa array angka. Pada bar atau line, bentuknya berbeda.

## 2. Diagram batang

```tsx
<Chart
  type="bar"
  height={320}
  series={[{ name: "Jumlah", data: data.map((d) => d.jumlah) }]}
  options={{
    xaxis: { categories: data.map((d) => d.nama) },
    plotOptions: { bar: { horizontal: true } },
    dataLabels: { enabled: false },
  }}
/>
```

Batang horizontal lebih mudah dibaca saat nama kategori panjang. Jika kategori lebih dari lima atau enam, pilih batang daripada pie.

Untuk Next.js, muat `react-apexcharts` dengan `dynamic(..., { ssr: false })`.
