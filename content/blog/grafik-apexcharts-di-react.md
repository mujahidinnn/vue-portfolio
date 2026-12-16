---
title: "Grafik di React dengan ApexCharts: Konfigurasi yang Sering Dipakai"
description: Memasang react-apexcharts, menyusun options dan series, serta menangani data kosong dan layar kecil.
date: 2026-12-16
thumbnail: /blog/grafik-apexcharts-di-react.webp
---

Angka di dashboard lebih mudah dipahami kalau digambarkan. ApexCharts menyediakan grafik interaktif dengan tooltip dan legenda bawaan, dan `react-apexcharts` membungkusnya menjadi komponen React. Di tutorial ini kamu akan membuat dashboard kecil dari nol.

## Apa yang akan dibuat

Satu halaman berisi:

- diagram donat untuk komposisi per kategori;
- diagram batang horizontal untuk perbandingan;
- pilihan periode yang memperbarui kedua grafik;
- tampilan khusus saat data kosong, dan ukuran yang menyesuaikan layar kecil.

Konsep utamanya hanya dua. `series` berisi angka, sedangkan `options` mengatur tampilan. Kalau kamu memegang pembagian ini, hampir semua contoh di dokumentasi ApexCharts mudah diterjemahkan ke React.

## Prasyarat

- Node.js 20.19 ke atas atau 22.12 ke atas.
- Dasar React dan TypeScript.

Periksa juga lisensi ApexCharts sebelum dipakai untuk produk komersial, karena versi terbarunya memiliki syarat tersendiri.

## Menyiapkan proyek

```bash
npm create vite@latest grafik-dashboard -- --template react-ts
cd grafik-dashboard
npm install
npm i apexcharts react-apexcharts
```

`apexcharts` adalah mesin grafiknya, sementara `react-apexcharts` adalah pembungkus React. Keduanya harus dipasang.

Ganti isi `src/index.css`:

```css
body { margin: 0; padding: 16px; font-family: sans-serif; }
.kisi {
  display: grid; gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr));
}
.kisi > section { min-width: 0; border: 1px solid #ccc; padding: 12px; }
```

`min-width: 0` mencegah grafik mendorong kolom grid melebar melebihi layar.

## Langkah 1: Siapkan data

```ts
type Item = { nama: string; jumlah: number };

const DATA: Record<string, Item[]> = {
  "Periode 1": [
    { nama: "Kategori A", jumlah: 42 },
    { nama: "Kategori B", jumlah: 28 },
    { nama: "Kategori C", jumlah: 15 },
  ],
  "Periode 2": [],
};
```

Ini data contoh. Periode kedua sengaja kosong agar kamu bisa menguji kondisi tanpa data. Simpan data dalam bentuk yang alami, yaitu daftar objek, lalu ubah ke bentuk yang diminta grafik saat akan ditampilkan.

## Langkah 2: Diagram donat

```tsx
<Chart
  type="donut"
  height={320}
  series={data.map((d) => d.jumlah)}
  options={{
    labels: data.map((d) => d.nama),
    legend: { position: "bottom" },
  }}
/>
```

Pada pie dan donat, `series` adalah array angka biasa dan nama tiap potongan ada di `labels`. Urutan keduanya harus sama, itulah sebabnya keduanya diturunkan dari array yang sama. Donat cocok untuk menunjukkan bagian dari keseluruhan dengan sedikit kategori. Kalau kategorinya lebih dari lima atau enam, potongannya sulit dibandingkan.

## Langkah 3: Diagram batang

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

Berbeda dengan donat, `series` pada bar berbentuk array objek, dan tiap objek adalah satu kelompok data. Nama kategori diletakkan di `xaxis.categories`, termasuk saat batangnya horizontal. Batang horizontal lebih enak dibaca ketika nama kategorinya panjang.

## Langkah 4: Format angka

```ts
const format = (n: number) => n.toLocaleString("id-ID");

const options = {
  tooltip: { y: { formatter: format } },
};
```

`formatter` dipanggil setiap kali ApexCharts akan menampilkan nilai. `toLocaleString("id-ID")` memberi pemisah ribuan sesuai kebiasaan Indonesia, tanpa pustaka tambahan. Untuk rupiah, pakai `Intl.NumberFormat` dengan `style: "currency"` dan `currency: "IDR"`.

## Langkah 5: Tangani data kosong

```tsx
if (!data.some((d) => d.jumlah > 0)) return <p>Belum ada data.</p>;
```

Donat dengan `series` kosong atau semuanya nol hanya menghasilkan ruang kosong yang terlihat seperti bug. Pesan yang jelas lebih membantu. Untuk data dari server, bedakan juga tiga keadaan: sedang memuat, gagal, dan memang kosong.

## Langkah 6: Sesuaikan untuk layar kecil

```ts
responsive: [{ breakpoint: 640, options: { chart: { height: 260 } } }]
```

Lebar grafik mengikuti container secara otomatis. Opsi `responsive` menimpa sebagian konfigurasi ketika lebar layar di bawah `breakpoint`, misalnya untuk mengurangi tinggi atau memindahkan legenda.

## Komponen lengkap

Isi `src/App.tsx`:

```tsx
import { useMemo, useState } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";

type Item = { nama: string; jumlah: number };

const DATA: Record<string, Item[]> = {
  "Periode 1": [
    { nama: "Kategori A", jumlah: 42 },
    { nama: "Kategori B", jumlah: 28 },
    { nama: "Kategori C", jumlah: 15 },
  ],
  "Periode 2": [],
};

const format = (n: number) => n.toLocaleString("id-ID");

function Grafik({ data }: { data: Item[] }) {
  const { donat, batang } = useMemo(() => {
    const nama = data.map((d) => d.nama);
    const dasar: ApexOptions = {
      tooltip: { y: { formatter: format } },
      responsive: [{ breakpoint: 640, options: { chart: { height: 260 } } }],
    };
    const donat: ApexOptions = { ...dasar, labels: nama, legend: { position: "bottom" } };
    const batang: ApexOptions = {
      ...dasar,
      xaxis: { categories: nama },
      plotOptions: { bar: { horizontal: true } },
      dataLabels: { enabled: false },
    };
    return { donat, batang };
  }, [data]);

  if (!data.some((d) => d.jumlah > 0)) return <p>Belum ada data.</p>;

  const angka = data.map((d) => d.jumlah);

  return (
    <div className="kisi">
      <section>
        <h2>Komposisi</h2>
        <Chart type="donut" height={320} series={angka} options={donat} />
      </section>
      <section>
        <h2>Perbandingan</h2>
        <Chart type="bar" height={320} series={[{ name: "Jumlah", data: angka }]} options={batang} />
      </section>
    </div>
  );
}

export default function App() {
  const [periode, setPeriode] = useState("Periode 1");

  return (
    <main>
      <select value={periode} onChange={(e) => setPeriode(e.target.value)}>
        {Object.keys(DATA).map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      <Grafik data={DATA[periode]} />
    </main>
  );
}
```

Jalankan dengan `npm run dev`. Saat periode diganti, props `series` dan `options` berubah dan pembungkusnya memperbarui grafik. Kamu tidak perlu memanggil metode update sendiri. `useMemo` menjaga objek `options` tetap sama selama datanya tidak berubah, sehingga render lain tidak memicu pembaruan grafik yang sia-sia.

## Error yang sering muncul

**Grafik tidak muncul dan console menyebut masalah `series`.** Bentuk `series` tidak sesuai tipe grafik. Donat dan pie memakai `number[]`, sedangkan bar dan line memakai array objek berisi `data`.

**Label kategori tidak berubah saat data berganti.** Kamu mengubah isi objek `options` yang lama. Buat objek baru, jangan memutasi.

**`window is not defined` di Next.js.** Muat dengan `dynamic(() => import("react-apexcharts"), { ssr: false })` di dalam Client Component.

**Grafik melebar keluar dari kartu.** Item grid atau flex belum diberi `min-width: 0`.

**Angka tampil sebagai string atau urutannya aneh.** API mengirim angka dalam bentuk teks. Ubah dengan `Number()` sebelum dimasukkan ke `series`.

## Ringkasan

Pisahkan angka ke `series` dan tampilan ke `options`, pilih bentuk grafik sesuai pertanyaannya, format angka sesuai lokal, dan selalu siapkan tampilan untuk data kosong. Langkah berikutnya, ganti objek `DATA` dengan respons API dan tambahkan status memuat serta gagal.

## Referensi

- [ApexCharts: React](https://apexcharts.com/docs/react-charts/)
- [ApexCharts: opsi chart](https://apexcharts.com/docs/options/chart/)
- [ApexCharts: opsi xaxis](https://apexcharts.com/docs/options/xaxis/)
- [react-apexcharts di GitHub](https://github.com/apexcharts/react-apexcharts)
- [MDN: Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat)
- [React: useMemo](https://react.dev/reference/react/useMemo)
