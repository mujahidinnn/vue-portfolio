---
title: "Mengoptimasi Render Peta Leaflet yang Datanya Banyak"
description: Canvas, clustering marker, penyederhanaan GeoJSON, dan memuat data sesuai area yang terlihat.
date: 2026-12-16
thumbnail: /blog/optimasi-render-peta-leaflet.webp
draft: true
---

Peta mulai tersendat ketika ribuan marker atau poligon rumit digambar sekaligus. Ukur dulu di tab Performance, lalu pilih penanganannya.

## 1. Gambar di canvas

Secara bawaan, setiap bentuk vektor menjadi elemen SVG. Canvas jauh lebih ringan untuk ribuan bentuk.

```tsx
<MapContainer preferCanvas center={[-7.8, 110.37]} zoom={11} />
```

Ini berlaku untuk path seperti poligon, garis, dan `CircleMarker`. `Marker` biasa tetap elemen DOM, jadi untuk ribuan titik pakai `CircleMarker`.

## 2. Kelompokkan marker

```bash
npm i react-leaflet-cluster
```

```tsx
<MarkerClusterGroup chunkedLoading>
  {titik.map((t) => <Marker key={t.id} position={[t.lat, t.lng]} />)}
</MarkerClusterGroup>
```

## 3. Ringankan GeoJSON

Sederhanakan geometri sebelum dikirim ke browser:

```bash
npx mapshaper wilayah.geojson -simplify 10% keep-shapes -o wilayah-ringan.geojson
```

Periksa hasilnya pada zoom terdekat, lalu atur persentasenya.

## 4. Muat sesuai area yang terlihat

```tsx
function PemantauArea({ onChange }: { onChange: (bbox: string) => void }) {
  const map = useMapEvents({
    moveend: () => onChange(map.getBounds().toBBoxString()),
  });
  return null;
}
```

Kirim `bbox` ke API agar server hanya mengembalikan data di area tersebut. Untuk data yang sangat besar, pindah ke vector tile.

## 5. Hindari render ulang yang tidak perlu

- Simpan GeoJSON hasil olahan dengan `useMemo`.
- Ubah warna lewat `setStyle` pada layer, bukan membuat ulang seluruh layer.
- Jangan menaruh posisi kursor atau zoom di state global yang membuat semua layer ikut render.
