---
title: "Mengoptimasi Render Peta Leaflet yang Datanya Banyak"
description: Canvas, clustering marker, penyederhanaan GeoJSON, dan memuat data sesuai area yang terlihat.
date: 2026-12-16
thumbnail: /blog/optimasi-render-peta-leaflet.webp
---

Peta yang lancar dengan seratus titik bisa mulai tersendat ketika datanya menjadi ribuan marker atau poligon yang rumit. Di tutorial ini kamu akan membuat sendiri kondisi itu, lalu menanganinya satu per satu.

## Apa yang akan dibuat

Sebuah peta berisi 10.000 titik buatan dengan tiga mode tampilan:

- marker biasa yang dikelompokkan (clustering);
- titik yang digambar di canvas;
- titik yang dimuat hanya untuk area yang sedang terlihat.

Alasannya, biaya render peta terutama datang dari tiga hal: jumlah elemen di DOM, jumlah simpul geometri yang harus dihitung ulang, dan banyaknya data yang diunduh. Setiap teknik di bawah menyasar salah satunya. Karena itu kamu perlu tahu dulu mana masalahmu.

## Prasyarat

- Node.js 20.19 ke atas atau 22.12 ke atas.
- Dasar React, TypeScript, dan React Leaflet.
- Browser dengan DevTools.

## Menyiapkan proyek

```bash
npm create vite@latest peta-cepat -- --template react-ts
cd peta-cepat
npm install
npm i leaflet react-leaflet @react-leaflet/core react-leaflet-cluster
npm i -D @types/leaflet
```

Ganti isi `src/index.css`:

```css
html, body, #root { margin: 0; height: 100%; }
.bungkus { position: relative; height: 100%; }
.panel { position: absolute; top: 12px; right: 12px; z-index: 1000; }
```

## Langkah 1: Buat data uji

```ts
type Titik = { id: number; lat: number; lng: number };

const TITIK: Titik[] = Array.from({ length: 10_000 }, (_, id) => ({
  id,
  lat: -7.8 + (Math.random() - 0.5) * 0.4,
  lng: 110.37 + (Math.random() - 0.5) * 0.4,
}));
```

Data dibuat di luar komponen agar hanya terbentuk sekali. Kalau dibuat di dalam komponen, posisinya berubah setiap render dan React harus memperbarui semua marker.

Sebelum mengubah apa pun, buka tab Performance di DevTools, rekam saat kamu menggeser dan memperbesar peta, lalu lihat bagian mana yang memakan waktu. Ulangi rekaman yang sama setelah setiap perubahan supaya perbandingannya adil. Uji juga dengan CPU throttling, karena perangkat penggunamu bisa jauh lebih lambat daripada laptopmu.

## Langkah 2: Kelompokkan marker

Setiap `Marker` adalah elemen DOM tersendiri. Sepuluh ribu marker berarti sepuluh ribu elemen yang harus diposisikan. Clustering menggabungkan titik yang berdekatan menjadi satu lingkaran berisi jumlahnya.

```tsx
<MarkerClusterGroup chunkedLoading>
  {TITIK.map((t) => (
    <Marker key={t.id} position={[t.lat, t.lng]} icon={ikon} />
  ))}
</MarkerClusterGroup>
```

`chunkedLoading` memecah proses memasukkan marker menjadi beberapa bagian, sehingga halaman tidak membeku selama pemuatan. Sejak versi 3, CSS cluster harus diimpor sendiri. Perlu diingat, React tetap membuat 10.000 komponen. Clustering mengurangi elemen yang tampil di layar, bukan jumlah data di memori.

## Langkah 3: Gambar di canvas

Secara bawaan, bentuk vektor Leaflet digambar sebagai elemen SVG, satu elemen per bentuk. Dengan `preferCanvas`, semuanya digambar pada satu elemen `canvas`.

```tsx
<MapContainer preferCanvas center={[-7.8, 110.37]} zoom={11}>
  {TITIK.map((t) => (
    <CircleMarker key={t.id} center={[t.lat, t.lng]} radius={3} />
  ))}
</MapContainer>
```

Pengaturan ini berlaku untuk path seperti poligon, garis, dan `CircleMarker`. `Marker` biasa tetap elemen DOM, jadi prop ini tidak berpengaruh padanya. `preferCanvas` hanya dibaca saat peta dibuat, sehingga harus diisi sejak awal. Konsekuensinya, kamu tidak bisa menata tiap bentuk dengan CSS.

## Langkah 4: Muat sesuai area yang terlihat

Titik di luar layar tidak perlu digambar. Ambil batas peta setiap kali pengguna selesai menggeser.

```tsx
function TitikTerlihat() {
  const map = useMap();
  const [batas, setBatas] = useState(() => map.getBounds());
  useMapEvents({ moveend: () => setBatas(map.getBounds()) });

  return TITIK.filter((t) => batas.contains([t.lat, t.lng])).map((t) => (
    <CircleMarker key={t.id} center={[t.lat, t.lng]} radius={3} />
  ));
}
```

Event `moveend` hanya terpicu setelah pergeseran atau zoom selesai, bukan di setiap frame seperti `move`. Penyaringan di browser ini membantu render, tetapi seluruh data tetap diunduh. Kalau datanya sangat besar, kirim batasnya ke server:

```ts
const url = `/api/titik?bbox=${map.getBounds().toBBoxString()}`;
```

`toBBoxString()` menghasilkan `barat,selatan,timur,utara`. Batalkan permintaan lama dengan `AbortController` supaya respons yang terlambat tidak menimpa data terbaru. Batasi juga jumlah hasil di server, karena saat zoom jauh seluruh data masuk ke dalam area.

## Langkah 5: Ringankan GeoJSON

Untuk poligon, masalahnya sering ada pada jumlah simpul. Sederhanakan sebelum dikirim ke browser:

```bash
npx mapshaper wilayah.geojson -simplify 10% keep-shapes -o precision=0.00001 wilayah-ringan.geojson
```

`10%` berarti mempertahankan sekitar sepuluh persen simpul, `keep-shapes` menjaga poligon kecil tidak hilang, dan `precision` memangkas angka desimal yang tidak perlu. Periksa hasilnya pada zoom terdekat, lalu atur persentasenya.

## Langkah 6: Hindari render ulang yang tidak perlu

```tsx
const penanda = useMemo(
  () => TITIK.map((t) => <Marker key={t.id} position={[t.lat, t.lng]} icon={ikon} />),
  [],
);
```

Tanpa `useMemo`, setiap perubahan state pada komponen induk membuat React membandingkan ulang ribuan marker. Selain itu, jangan menyimpan posisi kursor atau zoom di state global yang membuat semua layer ikut render. Untuk mengganti warna satu bentuk, panggil `setStyle` pada layer-nya, tidak perlu membuat ulang semuanya.

## Komponen lengkap

Isi `src/App.tsx`:

```tsx
import { useMemo, useState } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import "leaflet/dist/leaflet.css";
import "react-leaflet-cluster/dist/assets/MarkerCluster.css";
import "react-leaflet-cluster/dist/assets/MarkerCluster.Default.css";

type Titik = { id: number; lat: number; lng: number };
type Mode = "cluster" | "canvas" | "area";

const TITIK: Titik[] = Array.from({ length: 10_000 }, (_, id) => ({
  id,
  lat: -7.8 + (Math.random() - 0.5) * 0.4,
  lng: 110.37 + (Math.random() - 0.5) * 0.4,
}));

const ikon = L.divIcon({
  className: "",
  html: '<span style="display:block;width:10px;height:10px;border-radius:50%;background:#1d4ed8"></span>',
  iconSize: [10, 10],
});

const lingkaran = (t: Titik) => <CircleMarker key={t.id} center={[t.lat, t.lng]} radius={3} />;

function TitikTerlihat() {
  const map = useMap();
  const [batas, setBatas] = useState(() => map.getBounds());
  useMapEvents({ moveend: () => setBatas(map.getBounds()) });
  return TITIK.filter((t) => batas.contains([t.lat, t.lng])).map(lingkaran);
}

export default function App() {
  const [mode, setMode] = useState<Mode>("cluster");
  const penanda = useMemo(
    () => TITIK.map((t) => <Marker key={t.id} position={[t.lat, t.lng]} icon={ikon} />),
    [],
  );
  const semuaLingkaran = useMemo(() => TITIK.map(lingkaran), []);

  return (
    <div className="bungkus">
      <MapContainer center={[-7.8, 110.37]} zoom={11} preferCanvas style={{ height: "100%" }}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap contributors"
        />
        {mode === "cluster" && <MarkerClusterGroup chunkedLoading>{penanda}</MarkerClusterGroup>}
        {mode === "canvas" && semuaLingkaran}
        {mode === "area" && <TitikTerlihat />}
      </MapContainer>

      <select className="panel" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
        <option value="cluster">Cluster</option>
        <option value="canvas">Canvas</option>
        <option value="area">Area terlihat</option>
      </select>
    </div>
  );
}
```

Coba pindah antar mode sambil merekam di tab Performance. Cluster cocok ketika pengguna ingin melihat kepadatan, canvas ketika semua titik harus terlihat, dan pemuatan per area ketika datanya tidak layak diunduh sekaligus.

## Error yang sering muncul

**Cluster tampil tanpa gaya.** Dua file CSS cluster belum diimpor.

**Konflik peer dependency saat instalasi.** `react-leaflet-cluster` versi 4 membutuhkan React 19 dan React Leaflet 5. Untuk proyek React 18, pakai versi 2.

**`preferCanvas` seperti tidak berpengaruh.** Kamu memakai `Marker`, bukan path. Ganti dengan `CircleMarker`.

**Titik hilang setelah peta digeser.** State batas tidak diperbarui. Pastikan komponen yang memakai `useMapEvents` berada di dalam `MapContainer`.

## Ringkasan

Ukur dulu, lalu pilih obatnya: clustering untuk marker yang menumpuk, canvas untuk banyak bentuk vektor, pemuatan per area untuk data besar, penyederhanaan untuk geometri rumit, dan memoisasi untuk render React yang berlebihan. Jika semua itu masih kurang, pertimbangkan vector tile, yang mengirim data dalam potongan sesuai zoom.

## Referensi

- [Leaflet: opsi preferCanvas](https://leafletjs.com/reference.html#map-prefercanvas)
- [React Leaflet: hooks](https://react-leaflet.js.org/docs/api-map/)
- [react-leaflet-cluster](https://github.com/akursat/react-leaflet-cluster)
- [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster)
- [Mapshaper](https://github.com/mbloch/mapshaper)
- [React: useMemo](https://react.dev/reference/react/useMemo)
