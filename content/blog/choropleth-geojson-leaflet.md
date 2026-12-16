---
title: "Choropleth di Leaflet: Mewarnai Wilayah Berdasarkan Data"
description: Menampilkan GeoJSON di react-leaflet, memberi warna per kelas nilai, tooltip, sorotan saat hover, dan legenda.
date: 2026-12-16
thumbnail: /blog/choropleth-geojson-leaflet.webp
draft: true
---

Choropleth menjawab pertanyaan "wilayah mana yang tinggi" lebih cepat daripada tabel. Bahannya dua: batas wilayah dalam GeoJSON dan satu angka per wilayah.

## 1. Kelas warna

Simpan ambang dan warna di satu tempat agar peta dan legenda tidak berbeda.

```ts
const KELAS = [
  { min: 100, color: "#7f1d1d", label: "≥ 100" },
  { min: 50, color: "#dc2626", label: "50–99" },
  { min: 10, color: "#f97316", label: "10–49" },
  { min: 0, color: "#fde68a", label: "0–9" },
];

const warna = (n?: number) =>
  n == null ? "#d4d4d4" : (KELAS.find((k) => n >= k.min)?.color ?? "#d4d4d4");
```

Wilayah tanpa data diberi abu-abu, bukan warna nilai nol.

## 2. Layer GeoJSON

```tsx
import { GeoJSON } from "react-leaflet";
import type { Path } from "leaflet";

<GeoJSON
  key={periode}
  data={wilayah}
  style={(f) => ({
    fillColor: warna(nilai[f?.properties.kode]),
    fillOpacity: 0.7,
    color: "#fff",
    weight: 1,
  })}
  onEachFeature={(f, layer) => {
    const n = nilai[f.properties.kode];
    layer.bindTooltip(`${f.properties.nama}: ${n ?? "tidak ada data"}`);
    layer.on({
      mouseover: () => (layer as Path).setStyle({ weight: 3 }),
      mouseout: () => (layer as Path).setStyle({ weight: 1 }),
    });
  }}
/>;
```

`key={periode}` penting: `GeoJSON` tidak membaca ulang `data` maupun `onEachFeature` ketika prop berubah. Mengganti key memaksa layer dibuat ulang.

## 3. Legenda

```tsx
<div className="legenda">
  {KELAS.map((k) => (
    <div key={k.min}>
      <span style={{ background: k.color }} /> {k.label}
    </div>
  ))}
</div>
```

## 4. Kalau peta terasa berat

- Sederhanakan geometri sebelum dikirim, misalnya dengan mapshaper.
- Pakai `preferCanvas` pada `MapContainer` agar poligon digambar di canvas.
- Kirim batas wilayah dan angka secara terpisah, sehingga geometri cukup diunduh sekali.
