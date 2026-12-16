---
title: "Tutorial Menggambar Area di Peta dan Menghitung Luasnya"
description: Menggambar poligon dengan Leaflet-Geoman, menghitung luas dengan Turf, dan menyimpan hasilnya sebagai GeoJSON.
date: 2026-12-16
thumbnail: /blog/gambar-area-di-peta-dan-hitung-luas.webp
draft: true
---

```bash
npm i leaflet react-leaflet @geoman-io/leaflet-geoman-free @turf/area
```

## 1. Kontrol gambar

```tsx
import { useEffect } from "react";
import { useMap } from "react-leaflet";
import area from "@turf/area";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";

function Gambar({ onSelesai }: { onSelesai: (geojson: GeoJSON.Feature, m2: number) => void }) {
  const map = useMap();

  useEffect(() => {
    map.pm.addControls({ drawMarker: false, drawCircleMarker: false, drawText: false, drawCircle: false });

    const buat = ({ layer }: { layer: any }) => {
      const geojson = layer.toGeoJSON();
      onSelesai(geojson, area(geojson));
    };
    map.on("pm:create", buat);

    return () => {
      map.off("pm:create", buat);
      map.pm.removeControls();
    };
  }, [map, onSelesai]);

  return null;
}
```

Letakkan `<Gambar />` di dalam `MapContainer`, dan bungkus `onSelesai` dengan `useCallback`.

## 2. Menampilkan luas

```ts
const teksLuas = (m2: number) =>
  m2 >= 10_000 ? `${(m2 / 10_000).toFixed(2)} ha` : `${Math.round(m2)} m²`;
```

`turf/area` menghitung dalam meter persegi dari koordinat bujur dan lintang.

## 3. Menyimpan

Simpan GeoJSON apa adanya. Urutan koordinatnya `[lng, lat]`, kebalikan dari `[lat, lng]` milik Leaflet. Jika poligon diedit, hitung ulang luasnya lewat event `pm:edit` pada layer.
