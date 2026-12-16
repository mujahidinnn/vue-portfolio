---
title: "Choropleth di Leaflet: Mewarnai Wilayah Berdasarkan Data"
description: Menampilkan GeoJSON di react-leaflet, memberi warna per kelas nilai, tooltip, sorotan saat hover, dan legenda.
date: 2026-12-16
thumbnail: /blog/choropleth-geojson-leaflet.webp
---

Tabel berisi puluhan wilayah dan angkanya sulit dibaca sekilas. Choropleth, yaitu peta yang mewarnai wilayah berdasarkan nilainya, menjawab pertanyaan "wilayah mana yang tinggi" jauh lebih cepat. Di tutorial ini kamu akan membuatnya dengan React Leaflet dan GeoJSON.

## Apa yang akan dibuat

Peta dengan beberapa wilayah contoh yang:

- diwarnai menurut kelas nilai;
- menampilkan tooltip nama dan angka;
- menebalkan garis tepi saat disorot;
- punya legenda dan pilihan periode data.

Bahannya hanya dua: batas wilayah dalam format GeoJSON dan satu angka per wilayah. Keduanya disambungkan lewat kode wilayah yang sama.

## Prasyarat

- Node.js 20.19 ke atas atau 22.12 ke atas.
- Dasar React dan TypeScript.
- Sudah pernah menampilkan peta dengan React Leaflet akan membantu, tetapi tidak wajib.

## Menyiapkan proyek

```bash
npm create vite@latest peta-choropleth -- --template react-ts
cd peta-choropleth
npm install
npm i leaflet react-leaflet
npm i -D @types/leaflet @types/geojson
```

Ganti isi `src/index.css`:

```css
html, body, #root { margin: 0; height: 100%; }
.bungkus { position: relative; height: 100%; }
.panel {
  position: absolute; right: 12px; bottom: 24px; z-index: 1000;
  background: #fff; color: #111; padding: 12px; border: 1px solid #999;
}
.panel i { display: inline-block; width: 12px; height: 12px; margin-right: 6px; }
```

`z-index: 1000` diperlukan agar panel berada di atas lapisan internal Leaflet.

## Langkah 1: Siapkan GeoJSON

Buat file `public/wilayah.geojson`. Isinya tiga kotak rekaan, cukup untuk belajar. Nanti kamu tinggal menggantinya dengan batas wilayah asli.

```json
{
  "type": "FeatureCollection",
  "features": [
    { "type": "Feature", "properties": { "kode": "A", "nama": "Wilayah A" },
      "geometry": { "type": "Polygon", "coordinates": [[[110.30,-7.80],[110.36,-7.80],[110.36,-7.74],[110.30,-7.74],[110.30,-7.80]]] } },
    { "type": "Feature", "properties": { "kode": "B", "nama": "Wilayah B" },
      "geometry": { "type": "Polygon", "coordinates": [[[110.36,-7.80],[110.42,-7.80],[110.42,-7.74],[110.36,-7.74],[110.36,-7.80]]] } },
    { "type": "Feature", "properties": { "kode": "C", "nama": "Wilayah C" },
      "geometry": { "type": "Polygon", "coordinates": [[[110.30,-7.86],[110.36,-7.86],[110.36,-7.80],[110.30,-7.80],[110.30,-7.86]]] } }
  ]
}
```

GeoJSON menulis koordinat dengan urutan `[bujur, lintang]`, kebalikan dari `[lintang, bujur]` milik Leaflet. Layer GeoJSON membaliknya sendiri, jadi jangan diubah manual. Titik pertama dan terakhir setiap ring poligon juga harus sama.

## Langkah 2: Tentukan kelas warna

```ts
const KELAS = [
  { min: 100, color: "#7f1d1d", label: "100 ke atas" },
  { min: 50, color: "#dc2626", label: "50 sampai 99" },
  { min: 10, color: "#f97316", label: "10 sampai 49" },
  { min: 0, color: "#fde68a", label: "0 sampai 9" },
];

const warna = (n?: number) =>
  n === undefined ? "#d4d4d4" : (KELAS.find((k) => n >= k.min)?.color ?? "#d4d4d4");
```

Ambang, warna, dan label disimpan dalam satu array agar peta dan legenda tidak pernah berbeda. Urutannya dari yang terbesar, karena `find` berhenti pada kecocokan pertama. Wilayah tanpa data diberi abu-abu, bukan warna kelas terendah, sebab "tidak ada data" dan "nilainya nol" adalah dua hal berbeda. Gunakan gradasi satu arah dari terang ke gelap supaya pembaca langsung paham mana yang lebih tinggi.

Pilih ambang berdasarkan sebaran datamu. Kalau hampir semua wilayah jatuh di satu kelas, petanya tidak menyampaikan apa-apa.

## Langkah 3: Muat batas wilayah

```ts
const [wilayah, setWilayah] = useState<FeatureCollection<Geometry, Props>>();
const [gagal, setGagal] = useState(false);

useEffect(() => {
  fetch("/wilayah.geojson")
    .then((res) => {
      if (!res.ok) throw new Error(res.statusText);
      return res.json();
    })
    .then(setWilayah)
    .catch(() => setGagal(true));
}, []);
```

Geometri diambil sekali saat komponen tampil. Pemeriksaan `res.ok` perlu karena `fetch` tidak menganggap status 404 sebagai error. Memisahkan geometri dari angka juga menguntungkan: batas wilayah jarang berubah dan bisa di-cache, sedangkan angkanya boleh diambil ulang kapan saja.

## Langkah 4: Gambar layer GeoJSON

```tsx
<GeoJSON
  key={periode}
  data={wilayah}
  style={(f) => ({
    fillColor: warna(data[f?.properties.kode]),
    fillOpacity: 0.7,
    color: "#fff",
    weight: 1,
  })}
  onEachFeature={(f, layer) => {
    const n = data[f.properties.kode];
    layer.bindTooltip(`${f.properties.nama}: ${n ?? "tidak ada data"}`);
    layer.on({
      mouseover: () => (layer as Path).setStyle({ weight: 4 }),
      mouseout: () => (layer as Path).setStyle({ weight: 1 }),
    });
  }}
/>
```

`style` dipanggil untuk setiap fitur dan menentukan warnanya. `onEachFeature` dipanggil sekali saat layer dibuat, cocok untuk memasang tooltip dan event.

Bagian `key={periode}` penting. Komponen `GeoJSON` hanya memperbarui `style` ketika prop berubah. Perubahan `data` dan `onEachFeature` diabaikan, sehingga tooltip bisa menampilkan angka lama. Dengan mengganti `key`, React membuang layer lama dan membuat yang baru.

Tooltip diisi dengan string yang dibaca sebagai HTML. Kalau nama wilayah berasal dari masukan pengguna, escape dulu sebelum dipakai.

## Langkah 5: Tambahkan legenda

```tsx
<div className="panel">
  {KELAS.map((k) => (
    <div key={k.min}>
      <i style={{ background: k.color }} />
      {k.label}
    </div>
  ))}
</div>
```

Legenda cukup berupa elemen HTML biasa yang diposisikan di atas peta. Tanpa legenda, warna pada choropleth tidak punya arti. Sertakan juga keterangan untuk warna abu-abu.

## Komponen lengkap

Isi `src/App.tsx`:

```tsx
import { useEffect, useState } from "react";
import { GeoJSON, MapContainer, TileLayer } from "react-leaflet";
import type { Path } from "leaflet";
import type { FeatureCollection, Geometry } from "geojson";
import "leaflet/dist/leaflet.css";

type Props = { kode: string; nama: string };

// Angka contoh. Wilayah C sengaja tanpa data pada periode pertama.
const NILAI: Record<string, Record<string, number>> = {
  "Periode 1": { A: 120, B: 35 },
  "Periode 2": { A: 60, B: 8, C: 75 },
};

const KELAS = [
  { min: 100, color: "#7f1d1d", label: "100 ke atas" },
  { min: 50, color: "#dc2626", label: "50 sampai 99" },
  { min: 10, color: "#f97316", label: "10 sampai 49" },
  { min: 0, color: "#fde68a", label: "0 sampai 9" },
];

const warna = (n?: number) =>
  n === undefined ? "#d4d4d4" : (KELAS.find((k) => n >= k.min)?.color ?? "#d4d4d4");

export default function App() {
  const [wilayah, setWilayah] = useState<FeatureCollection<Geometry, Props>>();
  const [gagal, setGagal] = useState(false);
  const [periode, setPeriode] = useState("Periode 1");
  const data = NILAI[periode];

  useEffect(() => {
    fetch("/wilayah.geojson")
      .then((res) => {
        if (!res.ok) throw new Error(res.statusText);
        return res.json();
      })
      .then(setWilayah)
      .catch(() => setGagal(true));
  }, []);

  if (gagal) return <p>Batas wilayah gagal dimuat.</p>;
  if (!wilayah) return <p>Memuat peta...</p>;

  return (
    <div className="bungkus">
      <MapContainer center={[-7.8, 110.36]} zoom={12} preferCanvas style={{ height: "100%" }}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap contributors"
        />
        <GeoJSON
          key={periode}
          data={wilayah}
          style={(f) => ({
            fillColor: warna(data[f?.properties.kode]),
            fillOpacity: 0.7,
            color: "#fff",
            weight: 1,
          })}
          onEachFeature={(f, layer) => {
            const n = data[f.properties.kode];
            layer.bindTooltip(`${f.properties.nama}: ${n ?? "tidak ada data"}`);
            layer.on({
              mouseover: () => (layer as Path).setStyle({ weight: 4 }),
              mouseout: () => (layer as Path).setStyle({ weight: 1 }),
            });
          }}
        />
      </MapContainer>

      <div className="panel">
        <select value={periode} onChange={(e) => setPeriode(e.target.value)}>
          {Object.keys(NILAI).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        {KELAS.map((k) => (
          <div key={k.min}>
            <i style={{ background: k.color }} />
            {k.label}
          </div>
        ))}
        <div>
          <i style={{ background: "#d4d4d4" }} />
          Tidak ada data
        </div>
      </div>
    </div>
  );
}
```

Jalankan `npm run dev`, lalu ganti periodenya. Warna dan isi tooltip ikut berubah.

## Error yang sering muncul

**Warna berubah tetapi tooltip masih angka lama.** `key` pada `GeoJSON` belum ikut berubah. Kalau angkanya datang dari server, gunakan key yang berganti setiap kali data baru diterima.

**Semua wilayah abu-abu.** Kode di GeoJSON tidak cocok dengan kode di data. Periksa huruf besar, spasi, dan tipe datanya, misalnya `"01"` dibanding `1`.

**Poligon muncul di tempat yang salah atau tidak muncul.** Urutan koordinat terbalik, atau file memakai sistem proyeksi selain WGS 84. Konversi dulu ke bujur dan lintang.

**`Unexpected token '<'` saat memuat GeoJSON.** Path file salah, sehingga server mengembalikan halaman HTML. File di folder `public` diakses langsung dari root, tanpa menyebut `public`.

**Peta terasa berat.** Sederhanakan geometri dengan mapshaper sebelum dikirim. Prop `preferCanvas` juga membantu untuk poligon yang banyak.

## Ringkasan

Choropleth terdiri dari geometri, angka, dan aturan warna yang disambungkan lewat kode wilayah. Simpan aturan warna di satu tempat, bedakan data kosong dari nol, ganti `key` ketika data berubah, dan selalu sertakan legenda. Berikutnya, kamu bisa mengganti objek `NILAI` dengan respons API dan memakai batas wilayah asli dari sumber yang lisensinya jelas.

## Referensi

- [Leaflet: tutorial choropleth](https://leafletjs.com/examples/choropleth/)
- [Leaflet: memakai GeoJSON](https://leafletjs.com/examples/geojson/)
- [React Leaflet: komponen](https://react-leaflet.js.org/docs/api-components/)
- [RFC 7946: spesifikasi GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946)
- [Mapshaper](https://github.com/mbloch/mapshaper)
