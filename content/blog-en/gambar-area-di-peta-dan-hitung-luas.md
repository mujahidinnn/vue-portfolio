---
title: "Tutorial on Drawing Areas on a Map and Calculating Their Size"
description: Drawing polygons with Leaflet-Geoman, calculating area with Turf, and saving the result as GeoJSON.
date: 2026-12-16
thumbnail: /blog/gambar-area-di-peta-dan-hitung-luas.webp
---

Calculating land area, project boundaries, or service areas is a common need in map applications. Instead of asking users to type coordinates, it is more comfortable if they can draw directly. In this tutorial you will build that feature with Leaflet-Geoman and Turf.

## What we will build

A map that lets users.

- draw polygons and rectangles;
- drag vertices, move, and delete areas;
- see the size of each area in square meters or hectares;
- save the result as GeoJSON that stays after the page reloads.

The division of work is clear. Leaflet displays the map, Leaflet-Geoman provides the drawing tools, and Turf does the geographic calculations. You do not need to write the area formula yourself.

## Prerequisites

- Node.js 20.19 or higher, or 22.12 or higher.
- React, TypeScript, and `useEffect` basics.
- A little understanding of React Leaflet.

## Setting up the project

```bash
npm create vite@latest peta-luas -- --template react-ts
cd peta-luas
npm install
npm i leaflet react-leaflet @geoman-io/leaflet-geoman-free @turf/area
npm i -D @types/leaflet @types/geojson
```

The `@turf/area` package only contains the area function, so you do not need to install all of Turf.

Replace the contents of `src/index.css`.

```css
html, body, #root { margin: 0; height: 100%; }
.bungkus { position: relative; height: 100%; }
.panel {
  position: absolute; right: 12px; bottom: 24px; z-index: 1000;
  background: #fff; color: #111; padding: 12px; border: 1px solid #999;
}
```

## 1. Add the drawing controls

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

Just by importing Geoman, every map and layer gets a `pm` property. `addControls` shows the toolbar, and options set to `false` hide buttons that are not used. Circles are turned off on purpose because GeoJSON has no circle shape, so the exported result would only be the center point. Also call `map.pm.setLang("id")` so the toolbar hints are in Indonesian, as in the full component. The cleanup function matters, because in `StrictMode` effects run twice during development.

## 2. Capture the drawn shape

```ts
const grup = L.featureGroup().addTo(map);
const lapor = () => onChange(grup.toGeoJSON() as FeatureCollection);

map.on("pm:create", ({ layer }) => {
  grup.addLayer(layer);
  lapor();
});
```

The `pm:create` event fires after the user finishes one shape. All shapes are collected in one `featureGroup`, so everything inside can be exported at once with `toGeoJSON()`. The map is the source of data, while React only receives a copy.

## 3. Follow edits and deletions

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

`pm:edit` fires when a vertex is changed, while `pm:dragend` fires when the whole shape is moved. Both are attached to the layer, not to the map. Without this, the area figure would lag behind the shape you see.

## 4. Calculate and format the area

```ts
import area from "@turf/area";

const teksLuas = (m2: number) =>
  m2 >= 10_000 ? `${(m2 / 10_000).toFixed(2)} ha` : `${Math.round(m2)} m²`;

const luas = teksLuas(area(feature));
```

Turf's `area` takes GeoJSON and returns the area in square meters, taking the curvature of the earth into account. Do not calculate area directly from latitude and longitude numbers with a flat plane formula, because their unit is degrees. One hectare equals 10,000 square meters.

This result is a geometric estimate of the shape drawn on screen. Its accuracy depends on the imagery and how carefully the user draws, so it is not a replacement for field measurement in legal matters.

## 5. Save and reload

```ts
localStorage.setItem("area", JSON.stringify(data));

L.geoJSON(tersimpan).eachLayer((layer) => {
  grup.addLayer(layer);
  pantau(layer);
});
```

It is enough to save the GeoJSON as is, because the format is standard and can be sent to a server or opened in a GIS application. The area does not need to be saved, since it can be recalculated from the geometry. When loading, `L.geoJSON` turns the data back into editable layers. Note that the GeoJSON coordinate order is `[longitude, latitude]`, the opposite of Leaflet. Both functions already handle the conversion.

## Full component

Fill in `src/App.tsx`.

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
    // empty or corrupted, start from scratch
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
        {data.features.length === 0 && "No areas yet."}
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

`onChange` is filled with `setData`, whose reference is stable. If you replace it with your own function, wrap it in `useCallback` so the toolbar is not reinstalled on every render.

## Common errors

**`Cannot read properties of undefined` on `map.pm`.** Geoman has not been imported in the file you use, or it was imported after the map was created.

**Toolbar icons are blank.** The Geoman CSS has not been imported.

**Toolbar buttons appear twice or events fire twice.** The effect does not clean up the controls and listeners in the cleanup function.

**The area does not change after editing.** The `pm:edit` listener has not been attached to that layer, including layers loaded from storage.

**The area makes no sense.** The polygon intersects itself. Turn on rejection with `map.pm.setGlobalOptions({ allowSelfIntersection: false })`.

## Summary

You have built a complete area measuring tool. Geoman for drawing, one `featureGroup` as the collection of shapes, events to keep the data in sync, Turf for the area, and GeoJSON for storage. For use shared by many users, replace `localStorage` with an API and validate geometry on the server side.

## References

- [Leaflet-Geoman](https://github.com/geoman-io/leaflet-geoman)
- [Turf, area](https://turfjs.org/docs/api/area)
- [React Leaflet, hooks](https://react-leaflet.js.org/docs/api-map/)
- [Leaflet, API reference](https://leafletjs.com/reference.html)
- [RFC 7946, GeoJSON specification](https://datatracker.ietf.org/doc/html/rfc7946)
