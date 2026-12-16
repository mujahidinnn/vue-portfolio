---
title: "Tutorial Menggambar Area di Peta dan Menghitung Luasnya"
description: Menggambar poligon dengan Leaflet-Geoman, menghitung luas dengan Turf, dan menyimpan hasilnya sebagai GeoJSON.
date: 2026-12-16
thumbnail: /blog/gambar-area-di-peta-dan-hitung-luas.webp
---

Menghitung luas lahan, batas proyek, atau area layanan adalah kebutuhan umum di aplikasi peta. Daripada meminta pengguna mengetik koordinat, lebih nyaman kalau mereka menggambarnya langsung. Di tutorial ini kamu akan membuat fitur itu dengan Leaflet-Geoman dan Turf.

## Apa yang akan dibuat

Peta yang memungkinkan pengguna:

- menggambar poligon dan persegi panjang;
- menggeser titik sudut, memindahkan, dan menghapus area;
- melihat luas tiap area dalam meter persegi atau hektare;
- menyimpan hasilnya sebagai GeoJSON yang tetap ada setelah halaman dimuat ulang.

Pembagian tugasnya jelas. Leaflet menampilkan peta, Leaflet-Geoman menyediakan alat gambar, dan Turf melakukan perhitungan geografis. Kamu tidak perlu menulis rumus luas sendiri.

## Prasyarat

- Node.js 20.19 ke atas atau 22.12 ke atas.
- Dasar React, TypeScript, dan `useEffect`.
- Paham sedikit tentang React Leaflet.

## Menyiapkan proyek

```bash
npm create vite@latest peta-luas -- --template react-ts
cd peta-luas
npm install
npm i leaflet react-leaflet @geoman-io/leaflet-geoman-free @turf/area
npm i -D @types/leaflet @types/geojson
```

Paket `@turf/area` hanya berisi fungsi luas, jadi kamu tidak perlu memasang seluruh Turf.

Ganti isi `src/index.css`:

```css
html, body, #root { margin: 0; height: 100%; }
.bungkus { position: relative; height: 100%; }
.panel {
  position: absolute; right: 12px; bottom: 24px; z-index: 1000;
  background: #fff; color: #111; padding: 12px; border: 1px solid #999;
}
```

## Langkah 1: Pasang kontrol gambar

```tsx
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";

useEffect(() => {
  map.pm.addControls({
    drawMarker: false,
    drawCircleMarker: false,
    drawPolyline: false,
    drawCircle: false,
    drawText: false,
    cutPolygon: false,
    rotateMode: false,
  });
  return () => map.pm.removeControls();
}, [map]);
```

Cukup dengan mengimpor Geoman, setiap peta dan layer mendapat properti `pm`. `addControls` menampilkan toolbar, dan opsi bernilai `false` menyembunyikan tombol yang tidak dipakai. Lingkaran sengaja dimatikan karena GeoJSON tidak mengenal bentuk lingkaran, sehingga hasil ekspornya hanya titik pusat. Panggil juga `map.pm.setLang("id")` agar petunjuk toolbar berbahasa Indonesia, seperti di komponen lengkap. Fungsi cleanup penting, sebab di `StrictMode` efek dijalankan dua kali saat pengembangan.

## Langkah 2: Tangkap bentuk yang digambar

```ts
const grup = L.featureGroup().addTo(map);
const lapor = () => onChange(grup.toGeoJSON() as FeatureCollection);

map.on("pm:create", ({ layer }) => {
  grup.addLayer(layer);
  lapor();
});
```

Event `pm:create` terpicu setelah pengguna menyelesaikan satu bentuk. Semua bentuk dikumpulkan dalam satu `featureGroup`, sehingga seluruh isinya bisa diekspor sekaligus dengan `toGeoJSON()`. Peta menjadi sumber data, sedangkan React hanya menerima salinannya.

## Langkah 3: Ikuti perubahan dan penghapusan

```ts
const pantau = (layer: L.Layer) => {
  layer.on("pm:edit", lapor);
  layer.on("pm:dragend", lapor);
};

map.on("pm:remove", ({ layer }) => {
  grup.removeLayer(layer);
  lapor();
});
```

`pm:edit` terpicu ketika titik sudut diubah, sedangkan `pm:dragend` ketika seluruh bentuk dipindahkan. Keduanya dipasang pada layer, bukan pada peta. Tanpa ini, angka luas akan tertinggal dari bentuk yang terlihat.

## Langkah 4: Hitung dan format luas

```ts
import area from "@turf/area";

const teksLuas = (m2: number) =>
  m2 >= 10_000 ? `${(m2 / 10_000).toFixed(2)} ha` : `${Math.round(m2)} m²`;

const luas = teksLuas(area(feature));
```

`area` dari Turf menerima GeoJSON dan mengembalikan luas dalam meter persegi, dengan memperhitungkan kelengkungan bumi. Jangan menghitung luas langsung dari angka lintang dan bujur memakai rumus bidang datar, karena satuannya derajat. Satu hektare sama dengan 10.000 meter persegi.

Hasil ini adalah perkiraan geometris dari bentuk yang digambar di layar. Ketelitiannya bergantung pada citra dan ketelitian pengguna saat menggambar, sehingga bukan pengganti pengukuran lapangan untuk urusan legal.

## Langkah 5: Simpan dan muat ulang

```ts
localStorage.setItem("area", JSON.stringify(data));

L.geoJSON(tersimpan).eachLayer((layer) => {
  grup.addLayer(layer);
  pantau(layer);
});
```

Yang disimpan cukup GeoJSON apa adanya, karena formatnya standar dan bisa dikirim ke server atau dibuka di aplikasi GIS. Luas tidak perlu ikut disimpan, sebab bisa dihitung ulang dari geometrinya. Saat memuat, `L.geoJSON` mengubah data kembali menjadi layer yang bisa diedit. Perhatikan urutan koordinat GeoJSON `[bujur, lintang]`, kebalikan dari Leaflet. Konversinya sudah diurus oleh kedua fungsi tersebut.

## Komponen lengkap

Isi `src/App.tsx`:

```tsx
import { useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import area from "@turf/area";
import type { FeatureCollection } from "geojson";
import "@geoman-io/leaflet-geoman-free";
import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";

const KUNCI = "area-gambar";

function bacaTersimpan(): FeatureCollection {
  try {
    const data = JSON.parse(localStorage.getItem(KUNCI) ?? "");
    if (data?.type === "FeatureCollection") return data;
  } catch {
    // kosong atau rusak: mulai dari awal
  }
  return { type: "FeatureCollection", features: [] };
}

const teksLuas = (m2: number) =>
  m2 >= 10_000 ? `${(m2 / 10_000).toFixed(2)} ha` : `${Math.round(m2)} m²`;

function AlatGambar({ onChange }: { onChange: (data: FeatureCollection) => void }) {
  const map = useMap();

  useEffect(() => {
    const grup = L.featureGroup().addTo(map);
    const lapor = () => onChange(grup.toGeoJSON() as FeatureCollection);
    const pantau = (layer: L.Layer) => {
      grup.addLayer(layer);
      layer.on("pm:edit", lapor);
      layer.on("pm:dragend", lapor);
    };
    const dibuat = ({ layer }: { layer: L.Layer }) => {
      pantau(layer);
      lapor();
    };
    const dihapus = ({ layer }: { layer: L.Layer }) => {
      grup.removeLayer(layer);
      lapor();
    };

    L.geoJSON(bacaTersimpan()).eachLayer(pantau);

    map.pm.setLang("id");
    map.pm.addControls({
      drawMarker: false,
      drawCircleMarker: false,
      drawPolyline: false,
      drawCircle: false,
      drawText: false,
      cutPolygon: false,
      rotateMode: false,
    });
    map.on("pm:create", dibuat);
    map.on("pm:remove", dihapus);

    return () => {
      map.off("pm:create", dibuat);
      map.off("pm:remove", dihapus);
      map.pm.removeControls();
      grup.remove();
    };
  }, [map, onChange]);

  return null;
}

export default function App() {
  const [data, setData] = useState(bacaTersimpan);

  useEffect(() => {
    localStorage.setItem(KUNCI, JSON.stringify(data));
  }, [data]);

  return (
    <div className="bungkus">
      <MapContainer center={[-7.8, 110.37]} zoom={14} style={{ height: "100%" }}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap contributors"
        />
        <AlatGambar onChange={setData} />
      </MapContainer>

      <div className="panel">
        {data.features.length === 0 && "Belum ada area."}
        {data.features.map((f, i) => (
          <div key={i}>
            Area {i + 1}: {teksLuas(area(f))}
          </div>
        ))}
      </div>
    </div>
  );
}
```

`onChange` diisi dengan `setData`, yang referensinya stabil. Kalau kamu menggantinya dengan fungsi buatan sendiri, bungkus dengan `useCallback` agar toolbar tidak dipasang ulang setiap render.

## Error yang sering muncul

**`Cannot read properties of undefined` pada `map.pm`.** Geoman belum diimpor di file yang dipakai, atau diimpor setelah peta dibuat.

**Ikon toolbar kosong.** CSS Geoman belum diimpor.

**Tombol toolbar muncul dobel atau event terpanggil dua kali.** Efek tidak membersihkan kontrol dan listener pada fungsi cleanup.

**Luas tidak berubah setelah diedit.** Listener `pm:edit` belum dipasang pada layer tersebut, termasuk layer yang dimuat dari penyimpanan.

**Luas tidak masuk akal.** Poligon berpotongan dengan dirinya sendiri. Aktifkan penolakan lewat `map.pm.setGlobalOptions({ allowSelfIntersection: false })`.

## Ringkasan

Kamu sudah membuat alat ukur area lengkap: Geoman untuk menggambar, satu `featureGroup` sebagai kumpulan bentuk, event untuk menjaga data tetap sinkron, Turf untuk luas, dan GeoJSON untuk penyimpanan. Untuk pemakaian bersama banyak pengguna, ganti `localStorage` dengan API dan validasi geometri di sisi server.

## Referensi

- [Leaflet-Geoman](https://github.com/geoman-io/leaflet-geoman)
- [Turf: area](https://turfjs.org/docs/api/area)
- [React Leaflet: hooks](https://react-leaflet.js.org/docs/api-map/)
- [Leaflet: API reference](https://leafletjs.com/reference.html)
- [RFC 7946: spesifikasi GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946)
