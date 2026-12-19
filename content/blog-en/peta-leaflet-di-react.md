---
title: "Interactive Maps in React with Leaflet, Basic Setup"
description: Set up react-leaflet, a tile layer, markers with custom icons, popups, and fit the map view to the data.
date: 2026-12-16
thumbnail: /blog/peta-leaflet-di-react.webp
---

Almost every WebGIS app starts from the same arrangement, which is one map, a few basemap options, and then data on top. In this tutorial you will build that basic setup from an empty folder using React and Leaflet.

## What you will build

The result is a full-screen map. It contains the following.

- two basemaps the user can choose from;
- several markers whose colors follow the data status;
- a popup with the details of each point;
- a view that adjusts itself so all points are visible.

Leaflet is a lightweight JavaScript map library. React Leaflet wraps it into components, so the map can be composed with JSX. It is important to understand this split. React Leaflet is only a bridge, and the map behavior still belongs to Leaflet. So when you look for a way to do something, the Leaflet documentation is just as important.

## Prerequisites

- Node.js 20.19 or newer, or 22.12 or newer (a requirement of the latest Vite).
- React basics, which means components, props, and `useEffect`.
- An internet connection to download the map tiles.

## Set up the project

```bash
npm create vite@latest peta-dasar -- --template react-ts
cd peta-dasar
npm install
npm i leaflet react-leaflet
npm i -D @types/leaflet
```

React Leaflet version 5 needs React 19, which the latest Vite template already uses.

Replace the whole content of `src/index.css` with the simple reset below. The template's default styles limit the page width and would get in the way of a full-screen map.

```css
html,
body,
#root {
  margin: 0;
  height: 100%;
}
```

## 1. Show the first map

Replace the content of `src/App.tsx`.

```tsx
import { MapContainer, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export default function App() {
  return (
    <MapContainer center={[-7.8, 110.37]} zoom={12} style={{ height: "100%" }}>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution="&copy; OpenStreetMap contributors"
      />
    </MapContainer>
  );
}
```

Run `npm run dev` and open the address shown in the terminal. Three things are required. First, the Leaflet CSS must be imported, because the position of every map image piece is set there. Second, `MapContainer` must have a height. An empty `div` has zero height, so the map would be invisible. Third, `center` is written in the order `[latitude, longitude]`.

`TileLayer` fetches small square images that match the area and zoom currently in view. The `{z}`, `{x}`, and `{y}` parts of the URL are filled in automatically. The OpenStreetMap tile server has a usage policy, so read it before using it for an app with heavy traffic, and do not remove the attribution.

## 2. Add basemap options

```tsx
<LayersControl position="topright">
  <LayersControl.BaseLayer checked name="Jalan">
    <TileLayer
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution="&copy; OpenStreetMap contributors"
    />
  </LayersControl.BaseLayer>
  <LayersControl.BaseLayer name="Gelap">
    <TileLayer
      url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
      attribution="Tiles &copy; Esri"
      maxZoom={16}
    />
  </LayersControl.BaseLayer>
</LayersControl>
```

`LayersControl` shows a small button in the corner of the map for switching basemaps. `BaseLayer` entries replace each other, and the one marked `checked` is shown first. Note the `{z}/{y}/{x}` order in the Esri service, which differs from OpenStreetMap. If they are swapped, map pieces will show up in the wrong place. Also check the terms of use of each tile provider before using it in production.

## 3. Markers with custom icons

Leaflet's default marker icon often goes missing after bundling, because Leaflet guesses the location of its image files. The most practical fix is to build the icon from HTML with `L.divIcon`.

```tsx
const pin = (warna: string) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:16px;height:16px;border-radius:50%;background:${warna};border:2px solid #fff"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
```

`iconSize` sets the size of the icon box, while `iconAnchor` sets the point on the icon that sticks to the coordinate. For a circle, the anchor is in the center. `className: ""` removes the default white box of `divIcon`. Since the color is a parameter, you can tell statuses apart just by calling `pin` with another color.

One warning. The content of `html` is inserted into the page as is. Do not put user-provided text into it.

## 4. Show data and popups

```tsx
{lokasi.map((l) => (
  <Marker key={l.id} position={l.posisi} icon={ikon[l.status]}>
    <Popup>
      <strong>{l.nama}</strong>
      <br />
      Status: {l.status}
    </Popup>
  </Marker>
))}
```

Every `Marker` gets a unique `key`, like any React list. A `Popup` placed as a child of a marker opens automatically when the marker is clicked. Its content is plain JSX and the text is escaped by React, so it is safe to show data from a server. The icon objects are created once outside the component so they are not recreated on every render.

## 5. Fit the view to the data

The `center` and `zoom` props on `MapContainer` are only read when the map is first created. Changing their values through state will not move the map. For that you need to access the map instance through the `useMap` hook.

```tsx
function SesuaikanTampilan({ titik }: { titik: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (titik.length) map.fitBounds(titik, { padding: [50, 50], maxZoom: 15 });
  }, [map, titik]);
  return null;
}
```

This component renders nothing. Its only job is to run the effect, and it must sit inside `MapContainer` so `useMap` can find the map. `fitBounds` calculates the zoom that contains all points, `padding` adds distance from the edges, and `maxZoom` keeps the map from zooming in too far when there is only one point.

## Full component

The final content of `src/App.tsx`.

```tsx
import { useEffect } from "react";
import L from "leaflet";
import { LayersControl, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

type Status = "aktif" | "perbaikan";
type Lokasi = { id: number; nama: string; status: Status; posisi: [number, number] };

const lokasi: Lokasi[] = [
  { id: 1, nama: "Titik A", status: "aktif", posisi: [-7.782, 110.367] },
  { id: 2, nama: "Titik B", status: "perbaikan", posisi: [-7.801, 110.392] },
  { id: 3, nama: "Titik C", status: "aktif", posisi: [-7.824, 110.351] },
];

const semuaTitik = lokasi.map((l) => l.posisi);

const pin = (warna: string) =>
  L.divIcon({
    className: "",
    html: `<span style="display:block;width:16px;height:16px;border-radius:50%;background:${warna};border:2px solid #fff"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

const ikon: Record<Status, L.DivIcon> = {
  aktif: pin("#15803d"),
  perbaikan: pin("#c2410c"),
};

function SesuaikanTampilan({ titik }: { titik: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (titik.length) map.fitBounds(titik, { padding: [50, 50], maxZoom: 15 });
  }, [map, titik]);
  return null;
}

export default function App() {
  return (
    <MapContainer center={[-7.8, 110.37]} zoom={12} style={{ height: "100%" }}>
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="Jalan">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap contributors"
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Gelap">
          <TileLayer
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            attribution="Tiles &copy; Esri"
            maxZoom={16}
          />
        </LayersControl.BaseLayer>
      </LayersControl>

      {lokasi.map((l) => (
        <Marker key={l.id} position={l.posisi} icon={ikon[l.status]}>
          <Popup>
            <strong>{l.nama}</strong>
            <br />
            Status: {l.status}
          </Popup>
        </Marker>
      ))}

      <SesuaikanTampilan titik={semuaTitik} />
    </MapContainer>
  );
}
```

Notice that `semuaTitik` is created outside the component. If that array were created inside `App`, its reference would change on every render and the map would keep returning to its starting position. For data from a server, wrap it with `useMemo`.

## Common errors

**The map is empty or invisible.** The container height is zero. Make sure `style={{ height: "100%" }}` is paired with a height on `html`, `body`, and `#root`.

**Map pieces are scattered.** The Leaflet CSS has not been imported.

**The map is only partly filled inside a tab or modal.** The container size changed after the map was created. Call `map.invalidateSize()` after the tab or modal is shown.

**`window is not defined` in Next.js.** Leaflet needs a browser. Load the map component with `dynamic(() => import("./Peta"), { ssr: false })`. In the App Router, this call must live in a Client Component.

**`ERESOLVE` during installation.** Your project is still on React 18. Use `react-leaflet@4`, or upgrade React to version 19.

## Summary

You now have the foundation of an interactive map. `MapContainer` with a clear height, `TileLayer` as the basemap, `LayersControl` to switch views, `divIcon` for colorable markers, `Popup` for details, and `useMap` to control the map after it is created. The natural next step is to replace the sample data with data from your API, then add a GeoJSON layer for regional boundaries.

## References

- [React Leaflet, installation](https://react-leaflet.js.org/docs/start-installation/)
- [React Leaflet, components](https://react-leaflet.js.org/docs/api-components/)
- [Leaflet, API reference](https://leafletjs.com/reference.html)
- [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
- [Vite, getting started guide](https://vite.dev/guide/)
