---
title: "Optimizing Leaflet Map Rendering with Lots of Data"
description: Canvas, marker clustering, GeoJSON simplification, and loading data for the visible area.
date: 2026-12-16
thumbnail: /blog/optimasi-render-peta-leaflet.webp
---

A map that runs smoothly with a hundred points can start to stutter once the data grows to thousands of markers or complex polygons. In this tutorial you will create that situation yourself, then deal with it one step at a time.

## What you will build

A map with 10,000 generated points and three display modes.

- regular markers that are grouped (clustering);
- points drawn on a canvas;
- points loaded only for the area currently visible.

The reason is that the cost of rendering a map comes mainly from three things, which are the number of elements in the DOM, the number of geometry vertices that have to be recalculated, and the amount of data downloaded. Each technique below targets one of them. That is why you first need to know which one is your problem.

## Prerequisites

- Node.js 20.19 or newer, or 22.12 or newer.
- React, TypeScript, and React Leaflet basics.
- A browser with DevTools.

## Set up the project

```bash
npm create vite@latest peta-cepat -- --template react-ts
cd peta-cepat
npm install
npm i leaflet react-leaflet @react-leaflet/core react-leaflet-cluster
npm i -D @types/leaflet
```

Replace the contents of `src/index.css`.

```css
html, body, #root { margin: 0; height: 100%; }
.bungkus { position: relative; height: 100%; }
.panel { position: absolute; top: 12px; right: 12px; z-index: 1000; }
```

## 1. Create test data

```ts
type Titik = { id: number; lat: number; lng: number };

const TITIK: Titik[] = Array.from({ length: 10_000 }, (_, id) => ({
  id,
  lat: -7.8 + (Math.random() - 0.5) * 0.4,
  lng: 110.37 + (Math.random() - 0.5) * 0.4,
}));
```

The data is created outside the component so it is only built once. If it were created inside the component, the positions would change on every render and React would have to update all the markers.

Before changing anything, open the Performance tab in DevTools, record while you pan and zoom the map, then see which part takes the time. Repeat the same recording after each change so the comparison is fair. Also test with CPU throttling, because your users' devices can be much slower than your laptop.

## 2. Cluster the markers

Every `Marker` is its own DOM element. Ten thousand markers means ten thousand elements that have to be positioned. Clustering merges nearby points into a single circle showing their count.

```tsx
<MarkerClusterGroup chunkedLoading>
  {TITIK.map((t) => (
    <Marker key={t.id} position={[t.lat, t.lng]} icon={ikon} />
  ))}
</MarkerClusterGroup>
```

`chunkedLoading` splits the process of adding markers into several parts, so the page does not freeze while loading. Since version 3, the cluster CSS has to be imported yourself. Keep in mind that React still creates 10,000 components. Clustering reduces the elements shown on screen, not the amount of data in memory.

## 3. Draw on a canvas

By default, Leaflet vector shapes are drawn as SVG elements, one element per shape. With `preferCanvas`, everything is drawn on a single `canvas` element.

```tsx
<MapContainer preferCanvas center={[-7.8, 110.37]} zoom={11}>
  {TITIK.map((t) => (
    <CircleMarker key={t.id} center={[t.lat, t.lng]} radius={3} />
  ))}
</MapContainer>
```

This setting applies to paths such as polygons, lines, and `CircleMarker`. A regular `Marker` stays a DOM element, so this prop has no effect on it. `preferCanvas` is only read when the map is created, so it has to be set from the start. The consequence is that you cannot style each shape with CSS.

## 4. Load for the visible area

Points outside the screen do not need to be drawn. Get the map bounds each time the user finishes panning.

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

The `moveend` event only fires after a pan or zoom has finished, not on every frame like `move`. Filtering in the browser helps rendering, but all the data is still downloaded. If the data is very large, send the bounds to the server.

```ts
const url = `/api/titik?bbox=${map.getBounds().toBBoxString()}`;
```

`toBBoxString()` produces `west,south,east,north`. Cancel old requests with `AbortController` so a late response does not overwrite the latest data. Also limit the number of results on the server, because when zoomed far out all the data falls inside the area.

## 5. Lighten the GeoJSON

For polygons, the problem is often the number of vertices. Simplify before sending to the browser.

```bash
npx mapshaper wilayah.geojson -simplify 10% keep-shapes -o precision=0.00001 wilayah-ringan.geojson
```

`10%` means keeping about ten percent of the vertices, `keep-shapes` keeps small polygons from disappearing, and `precision` trims unnecessary decimal digits. Check the result at the closest zoom, then adjust the percentage.

## 6. Avoid unnecessary re-renders

```tsx
const penanda = useMemo(
  () => TITIK.map((t) => <Marker key={t.id} position={[t.lat, t.lng]} icon={ikon} />),
  [],
);
```

Without `useMemo`, every state change in the parent component makes React compare thousands of markers again. Also, do not keep the cursor position or zoom in global state that makes all layers render too. To change the color of a single shape, call `setStyle` on its layer, there is no need to recreate everything.

## The full component

Fill in `src/App.tsx`.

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

Try switching between modes while recording in the Performance tab. Cluster suits when users want to see density, canvas when every point has to be visible, and per-area loading when the data is not practical to download all at once.

## Common errors

**Clusters show without styling.** The two cluster CSS files have not been imported.

**Peer dependency conflict during installation.** `react-leaflet-cluster` version 4 needs React 19 and React Leaflet 5. For a React 18 project, use version 2.

**`preferCanvas` seems to have no effect.** You are using `Marker`, not a path. Replace it with `CircleMarker`.

**Points disappear after the map is panned.** The bounds state is not being updated. Make sure the component that uses `useMapEvents` is inside `MapContainer`.

## Summary

Measure first, then pick the remedy, which means clustering for stacked markers, canvas for many vector shapes, per-area loading for large data, simplification for complex geometry, and memoization for excessive React rendering. If all of that is still not enough, consider vector tiles, which send data in pieces according to zoom.

## References

- [Leaflet, preferCanvas option](https://leafletjs.com/reference.html#map-prefercanvas)
- [React Leaflet, hooks](https://react-leaflet.js.org/docs/api-map/)
- [react-leaflet-cluster](https://github.com/akursat/react-leaflet-cluster)
- [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster)
- [Mapshaper](https://github.com/mbloch/mapshaper)
- [React, useMemo](https://react.dev/reference/react/useMemo)
