---
title: "Peta Interaktif di React dengan Leaflet: Konfigurasi Dasar"
description: Memasang react-leaflet, tile layer, marker dengan ikon sendiri, popup, dan menyesuaikan tampilan peta ke data.
date: 2026-12-16
thumbnail: /blog/peta-leaflet-di-react.webp
---

Hampir semua aplikasi WebGIS dimulai dari susunan yang sama: satu peta, beberapa pilihan basemap, lalu data di atasnya. Di tutorial ini kamu akan membangun susunan dasar itu dari folder kosong memakai React dan Leaflet.

## Apa yang akan dibuat

Sebuah peta layar penuh dengan:

- dua basemap yang bisa dipilih pengguna;
- beberapa marker dengan warna mengikuti status data;
- popup berisi detail tiap titik;
- tampilan yang otomatis menyesuaikan diri agar semua titik terlihat.

Leaflet adalah pustaka peta JavaScript yang ringan. React Leaflet membungkusnya menjadi komponen, sehingga peta bisa disusun dengan JSX. Pemisahan ini penting dipahami: React Leaflet hanya jembatan, sedangkan perilaku petanya tetap milik Leaflet. Jadi ketika mencari cara melakukan sesuatu, dokumentasi Leaflet sama pentingnya.

## Prasyarat

- Node.js 20.19 ke atas atau 22.12 ke atas (syarat Vite versi terbaru).
- Dasar React: komponen, props, dan `useEffect`.
- Koneksi internet untuk mengunduh tile peta.

## Menyiapkan proyek

```bash
npm create vite@latest peta-dasar -- --template react-ts
cd peta-dasar
npm install
npm i leaflet react-leaflet
npm i -D @types/leaflet
```

React Leaflet versi 5 membutuhkan React 19, yang sudah dipakai template Vite terbaru.

Ganti seluruh isi `src/index.css` dengan reset sederhana berikut. Style bawaan template membatasi lebar halaman dan akan mengganggu peta layar penuh.

```css
html,
body,
#root {
  margin: 0;
  height: 100%;
}
```

## Langkah 1: Tampilkan peta pertama

Ganti isi `src/App.tsx`:

```tsx
import { MapContainer, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export default function App() {
  return (
    <MapContainer center={[-7.8, 110.37]} zoom={12} style={{ height: "100%" }}>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution="&copy; OpenStreetMap contributors"
      />
    </MapContainer>
  );
}
```

Jalankan `npm run dev` dan buka alamat yang muncul di terminal. Ada tiga hal yang wajib ada. Pertama, CSS Leaflet harus diimpor, karena posisi setiap potongan gambar peta diatur dari sana. Kedua, `MapContainer` harus punya tinggi. Elemen `div` tanpa isi tingginya nol, sehingga peta tidak terlihat. Ketiga, `center` ditulis dengan urutan `[lintang, bujur]`.

`TileLayer` mengambil gambar persegi berukuran kecil sesuai area dan zoom yang sedang dilihat. Bagian `{z}`, `{x}`, dan `{y}` di URL diisi otomatis. Server tile OpenStreetMap punya kebijakan pemakaian, jadi baca dulu sebelum memakainya untuk aplikasi dengan trafik besar, dan jangan hapus atribusinya.

## Langkah 2: Tambahkan pilihan basemap

```tsx
<LayersControl position="topright">
  <LayersControl.BaseLayer checked name="Jalan">
    <TileLayer
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution="&copy; OpenStreetMap contributors"
    />
  </LayersControl.BaseLayer>
  <LayersControl.BaseLayer name="Gelap">
    <TileLayer
      url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
      attribution="Tiles &copy; Esri"
      maxZoom={16}
    />
  </LayersControl.BaseLayer>
</LayersControl>
```

`LayersControl` menampilkan tombol kecil di pojok peta untuk berpindah basemap. `BaseLayer` bersifat saling menggantikan, dan yang diberi `checked` tampil pertama. Perhatikan urutan `{z}/{y}/{x}` pada layanan Esri yang berbeda dari OpenStreetMap. Kalau tertukar, potongan peta akan muncul di lokasi yang salah. Periksa juga ketentuan pemakaian setiap penyedia tile sebelum dipakai di produksi.

## Langkah 3: Marker dengan ikon sendiri

Ikon marker bawaan Leaflet sering hilang setelah proses bundling, karena Leaflet menebak lokasi file gambarnya. Cara paling praktis adalah membuat ikon dari HTML dengan `L.divIcon`.

```tsx
const pin = (warna: string) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:16px;height:16px;border-radius:50%;background:${warna};border:2px solid #fff"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
```

`iconSize` menentukan ukuran kotak ikon, sedangkan `iconAnchor` menentukan titik pada ikon yang menempel di koordinat. Untuk bulatan, jangkarnya ada di tengah. `className: ""` menghapus kotak putih bawaan `divIcon`. Karena warnanya berupa parameter, kamu bisa membedakan status hanya dengan memanggil `pin` dengan warna lain.

Satu peringatan: isi `html` disisipkan apa adanya ke halaman. Jangan memasukkan teks dari pengguna ke dalamnya.

## Langkah 4: Tampilkan data dan popup

```tsx
{lokasi.map((l) => (
  <Marker key={l.id} position={l.posisi} icon={ikon[l.status]}>
    <Popup>
      <strong>{l.nama}</strong>
      <br />
      Status: {l.status}
    </Popup>
  </Marker>
))}
```

Setiap `Marker` diberi `key` unik seperti daftar React pada umumnya. `Popup` yang ditaruh sebagai anak marker otomatis terbuka saat marker diklik. Isinya JSX biasa dan teksnya di-escape oleh React, sehingga aman untuk menampilkan data dari server. Objek ikon dibuat sekali di luar komponen agar tidak dibuat ulang pada setiap render.

## Langkah 5: Sesuaikan tampilan dengan data

Prop `center` dan `zoom` pada `MapContainer` hanya dibaca saat peta pertama kali dibuat. Mengubah nilainya lewat state tidak akan menggeser peta. Untuk itu kamu perlu mengakses instance peta lewat hook `useMap`.

```tsx
function SesuaikanTampilan({ titik }: { titik: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (titik.length) map.fitBounds(titik, { padding: [50, 50], maxZoom: 15 });
  }, [map, titik]);
  return null;
}
```

Komponen ini tidak menampilkan apa pun. Tugasnya hanya menjalankan efek, dan ia harus berada di dalam `MapContainer` supaya `useMap` bisa menemukan petanya. `fitBounds` menghitung zoom yang memuat semua titik, `padding` memberi jarak dari tepi, dan `maxZoom` mencegah peta terlalu dekat ketika datanya cuma satu.

## Komponen lengkap

Isi akhir `src/App.tsx`:

```tsx
import { useEffect } from "react";
import L from "leaflet";
import { LayersControl, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

type Status = "aktif" | "perbaikan";
type Lokasi = { id: number; nama: string; status: Status; posisi: [number, number] };

const lokasi: Lokasi[] = [
  { id: 1, nama: "Titik A", status: "aktif", posisi: [-7.782, 110.367] },
  { id: 2, nama: "Titik B", status: "perbaikan", posisi: [-7.801, 110.392] },
  { id: 3, nama: "Titik C", status: "aktif", posisi: [-7.824, 110.351] },
];

const semuaTitik = lokasi.map((l) => l.posisi);

const pin = (warna: string) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:16px;height:16px;border-radius:50%;background:${warna};border:2px solid #fff"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

const ikon: Record<Status, L.DivIcon> = {
  aktif: pin("#15803d"),
  perbaikan: pin("#c2410c"),
};

function SesuaikanTampilan({ titik }: { titik: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (titik.length) map.fitBounds(titik, { padding: [50, 50], maxZoom: 15 });
  }, [map, titik]);
  return null;
}

export default function App() {
  return (
    <MapContainer center={[-7.8, 110.37]} zoom={12} style={{ height: "100%" }}>
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="Jalan">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap contributors"
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Gelap">
          <TileLayer
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            attribution="Tiles &copy; Esri"
            maxZoom={16}
          />
        </LayersControl.BaseLayer>
      </LayersControl>

      {lokasi.map((l) => (
        <Marker key={l.id} position={l.posisi} icon={ikon[l.status]}>
          <Popup>
            <strong>{l.nama}</strong>
            <br />
            Status: {l.status}
          </Popup>
        </Marker>
      ))}

      <SesuaikanTampilan titik={semuaTitik} />
    </MapContainer>
  );
}
```

Perhatikan `semuaTitik` dibuat di luar komponen. Kalau array itu dibuat di dalam `App`, referensinya berubah setiap render dan peta akan terus kembali ke posisi awal. Untuk data dari server, bungkus dengan `useMemo`.

## Error yang sering muncul

**Peta kosong atau tidak terlihat.** Tinggi container bernilai nol. Pastikan `style={{ height: "100%" }}` disertai tinggi pada `html`, `body`, dan `#root`.

**Potongan peta berantakan.** CSS Leaflet belum diimpor.

**Peta hanya terisi sebagian di dalam tab atau modal.** Ukuran container berubah setelah peta dibuat. Panggil `map.invalidateSize()` setelah tab atau modalnya tampil.

**`window is not defined` di Next.js.** Leaflet membutuhkan browser. Muat komponen peta dengan `dynamic(() => import("./Peta"), { ssr: false })`. Pada App Router, pemanggilan ini harus berada di Client Component.

**`ERESOLVE` saat instalasi.** Proyekmu masih React 18. Pakai `react-leaflet@4`, atau naikkan React ke versi 19.

## Ringkasan

Kamu sudah punya fondasi peta interaktif: `MapContainer` dengan tinggi yang jelas, `TileLayer` sebagai basemap, `LayersControl` untuk berpindah tampilan, `divIcon` untuk marker yang bisa diwarnai, `Popup` untuk detail, dan `useMap` untuk mengendalikan peta setelah dibuat. Langkah berikutnya yang wajar adalah mengganti data contoh dengan data dari API-mu, lalu menambahkan layer GeoJSON untuk batas wilayah.

## Referensi

- [React Leaflet: instalasi](https://react-leaflet.js.org/docs/start-installation/)
- [React Leaflet: komponen](https://react-leaflet.js.org/docs/api-components/)
- [Leaflet: API reference](https://leafletjs.com/reference.html)
- [Kebijakan pemakaian tile OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)
- [Vite: panduan memulai](https://vite.dev/guide/)
