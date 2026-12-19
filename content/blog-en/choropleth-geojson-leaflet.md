---
title: "Choropleth in Leaflet, Coloring Regions by Data"
description: Show GeoJSON in react-leaflet, color it per value class, and add a tooltip, hover highlight, and legend.
date: 2026-12-16
thumbnail: /blog/choropleth-geojson-leaflet.webp
---

A table with dozens of regions and their numbers is hard to read at a glance. A choropleth, a map that colors regions by their value, answers the question "which regions are high" much faster. In this tutorial you will build one with React Leaflet and GeoJSON.

## What we will build

The result is a map with a few sample regions and the following features.

- colored by value class;
- a tooltip showing the name and number;
- a thicker border when highlighted;
- a legend and a data period selector.

There are only two ingredients. Region boundaries in GeoJSON format and one number per region. The two are joined through the same region code.

## Prerequisites

- Node.js 20.19 or newer, or 22.12 or newer.
- React and TypeScript basics.
- Having shown a map with React Leaflet before will help, but it isn't required.

## Setting up the project

```bash
npm create vite@latest peta-choropleth -- --template react-ts
cd peta-choropleth
npm install
npm i leaflet react-leaflet
npm i -D @types/leaflet @types/geojson
```

Replace the contents of `src/index.css`.

```css
html, body, #root { margin: 0; height: 100%; }
.bungkus { position: relative; height: 100%; }
.panel {
  position: absolute; right: 12px; bottom: 24px; z-index: 1000;
  background: #fff; color: #111; padding: 12px; border: 1px solid #999;
}
.panel i { display: inline-block; width: 12px; height: 12px; margin-right: 6px; }
```

`z-index: 1000` is needed so the panel sits above Leaflet's internal layers.

## 1. Prepare the GeoJSON

Create the file `public/wilayah.geojson`. It holds three made-up squares, enough for learning. Later you just swap it for real region boundaries.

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

GeoJSON writes coordinates in `[longitude, latitude]` order, the reverse of Leaflet's `[latitude, longitude]`. The GeoJSON layer flips them itself, so don't change them by hand. The first and last points of every polygon ring must also be the same.

## 2. Define the color classes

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

The thresholds, colors, and labels are kept in one array so the map and the legend never differ. The order goes from largest to smallest, because `find` stops at the first match. Regions without data get gray, not the lowest class color, since "no data" and "the value is zero" are two different things. Use a single-direction gradient from light to dark so readers immediately understand which is higher.

Pick thresholds based on how your data is distributed. If almost every region falls into one class, the map tells you nothing.

## 3. Load the region boundaries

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

The geometry is fetched once when the component appears. The `res.ok` check is needed because `fetch` doesn't treat a 404 status as an error. Separating the geometry from the numbers also pays off. Region boundaries rarely change and can be cached, while the numbers can be fetched again at any time.

## 4. Draw the GeoJSON layer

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

`style` is called for every feature and decides its color. `onEachFeature` is called once when the layer is created, which suits attaching the tooltip and events.

The `key={periode}` part matters. The `GeoJSON` component only updates `style` when a prop changes. Changes to `data` and `onEachFeature` are ignored, so the tooltip can show an old number. By changing the `key`, React throws away the old layer and creates a new one.

The tooltip is filled with a string that is read as HTML. If region names come from user input, escape them before use.

## 5. Add a legend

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

The legend is just a plain HTML element positioned above the map. Without a legend, the colors on a choropleth have no meaning. Also include a note for the gray color.

## Full component

Fill `src/App.tsx`.

```tsx
import { useEffect, useState } from "react";
import { GeoJSON, MapContainer, TileLayer } from "react-leaflet";
import type { Path } from "leaflet";
import type { FeatureCollection, Geometry } from "geojson";
import "leaflet/dist/leaflet.css";

type Props = { kode: string; nama: string };

// Sample numbers. Region C deliberately has no data in the first period.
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

Run `npm run dev`, then switch the period. The colors and the tooltip contents change with it.

## Common errors

**The color changes but the tooltip still shows the old number.** The `key` on `GeoJSON` didn't change along with the data. If the numbers come from a server, use a key that changes every time new data arrives.

**Every region is gray.** The codes in the GeoJSON don't match the codes in the data. Check letter case, spaces, and data types, for example `"01"` versus `1`.

**The polygon shows up in the wrong place or not at all.** The coordinate order is reversed, or the file uses a projection system other than WGS 84. Convert it to longitude and latitude first.

**`Unexpected token '<'` when loading the GeoJSON.** The file path is wrong, so the server returned an HTML page. Files in the `public` folder are served directly from the root, without mentioning `public`.

**The map feels heavy.** Simplify the geometry with mapshaper before sending it. The `preferCanvas` prop also helps with many polygons.

## Summary

A choropleth consists of geometry, numbers, and a color rule joined through the region code. Keep the color rule in one place, tell empty data apart from zero, change the `key` when the data changes, and always include a legend. Next, you can replace the `NILAI` object with an API response and use real region boundaries from a source with a clear license.

## References

- [Leaflet, choropleth tutorial](https://leafletjs.com/examples/choropleth/)
- [Leaflet, using GeoJSON](https://leafletjs.com/examples/geojson/)
- [React Leaflet, components](https://react-leaflet.js.org/docs/api-components/)
- [RFC 7946, the GeoJSON specification](https://datatracker.ietf.org/doc/html/rfc7946)
- [Mapshaper](https://github.com/mbloch/mapshaper)
