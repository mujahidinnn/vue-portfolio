---
title: "Peta Interaktif di React dengan Leaflet: Konfigurasi Dasar"
description: Memasang react-leaflet, tile layer, marker dengan ikon sendiri, popup, dan menyesuaikan tampilan peta ke data.
date: 2026-12-16
thumbnail: /blog/peta-leaflet-di-react.webp
draft: true
---

Sebagian besar dashboard WebGIS yang saya kerjakan dimulai dari susunan yang sama: satu peta, beberapa pilihan basemap, lalu layer data di atasnya.

## 1. Pasang

```bash
npm i leaflet react-leaflet
npm i -D @types/leaflet
```

CSS Leaflet wajib diimpor. Tanpa itu tile tampil berantakan.

```ts
import "leaflet/dist/leaflet.css";
```

## 2. Peta dan basemap

`MapContainer` harus punya tinggi. Tanpa tinggi, peta tidak terlihat.

```tsx
import { MapContainer, TileLayer, LayersControl } from "react-leaflet";

export function Peta() {
  return (
    <MapContainer center={[-7.8, 110.37]} zoom={11} style={{ height: "100vh" }}>
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="OpenStreetMap">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap contributors"
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Gelap">
          <TileLayer
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            attribution="Tiles &copy; Esri"
          />
        </LayersControl.BaseLayer>
      </LayersControl>
    </MapContainer>
  );
}
```

Perhatikan urutan `{z}/{y}/{x}` pada tile Esri, berbeda dengan OpenStreetMap. Periksa juga ketentuan pemakaian tiap penyedia tile sebelum dipakai di produksi.

## 3. Marker dengan ikon sendiri

Ikon bawaan Leaflet sering hilang setelah di-bundle. `divIcon` menghindari masalah itu dan warnanya bisa mengikuti data.

```tsx
import L from "leaflet";
import { Marker, Popup } from "react-leaflet";

const pin = (color: string) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:16px;height:16px;border-radius:50%;background:${color};border:2px solid #fff"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

<Marker position={[-7.8, 110.37]} icon={pin("#c2410c")}>
  <Popup>Titik contoh</Popup>
</Marker>;
```

## 4. Menyesuaikan tampilan ke data

`center` dan `zoom` hanya dibaca saat peta dibuat. Untuk mengubah tampilan sesudahnya, pakai instance peta lewat `useMap` di komponen anak.

```tsx
import { useEffect } from "react";
import { useMap } from "react-leaflet";

function FitTo({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length) map.fitBounds(points, { padding: [50, 50] });
  }, [map, points]);
  return null;
}
```

Di Next.js, muat komponen peta dengan `dynamic(..., { ssr: false })`, karena Leaflet membutuhkan `window`.
