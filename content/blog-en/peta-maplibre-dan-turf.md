---
title: "Interactive Maps with MapLibre GL JS and Turf.js"
description: A tutorial on building a web map with a GeoJSON layer, popups, click to place a point, a radius buffer, and distance calculation using Turf.js.
date: 2026-12-16
thumbnail: /blog/peta-maplibre-dan-turf.webp
---

MapLibre GL JS renders vector maps with WebGL, while Turf.js calculates geometry in the browser. Together they're enough to answer questions like "which places are within 1 km of this point?". That's what we're going to build.

## Goal

- Show a map with zoom and scale controls
- Show GeoJSON points along with popups
- Click the map to create a radius circle
- Highlight the points inside the radius and show the nearest one

## Prerequisites

- The latest Node.js LTS
- Basic JavaScript or TypeScript
- A browser that supports WebGL2

We use TypeScript without a framework so we can focus on the map. The concepts are the same if you move it to Vue or React later.

## 1. Create the project

```bash
npm create vite@latest peta-radius -- --template vanilla-ts
cd peta-radius
npm install
npm install maplibre-gl @turf/turf
```

Replace the contents of `index.html` so it has a map container and a small panel.

```html
<div id="panel">
  <label for="radius">Radius: <span id="radius-label">1</span> km</label>
  <input id="radius" type="range" min="0.5" max="3" step="0.1" value="1" />
  <p id="info">Click the map to start.</p>
</div>
<div id="map"></div>
```

Also delete the unused sample files, which are `src/counter.ts` and the `src/assets` folder.

## 2. Show the map

Fill in `src/main.ts`.

```ts
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "./style.css";

maplibregl.setWorkerUrl(workerUrl);

const map = new maplibregl.Map({
  container: "map",
  style: "https://demotiles.maplibre.org/style.json",
  center: [110.3695, -7.7956],
  zoom: 13,
});

map.addControl(new maplibregl.NavigationControl(), "top-right");
map.addControl(new maplibregl.ScaleControl(), "bottom-left");
```

There are three things to watch for.

- The coordinate order in MapLibre and GeoJSON is `[longitude, latitude]`, the opposite of what you usually copy from a map app.
- MapLibre processes data in a Web Worker. With Vite, the worker address has to be given through `setWorkerUrl`, and the `?worker&url` suffix makes sure the worker gets bundled.
- The map container must have a height. If its height is zero, the map is invisible.

The `demotiles` style only contains country borders, so it looks blank at city zoom. To make roads visible, swap it for a style from OpenFreeMap.

```ts
style: "https://tiles.openfreemap.org/styles/liberty",
```

Check the map provider's terms of use before using it in production.

## 3. Prepare the GeoJSON data

Create `src/places.ts`. The coordinates are samples around the center of Yogyakarta, good enough for practice.

```ts
import { featureCollection, point } from "@turf/turf";

export const places = featureCollection([
  point([110.3658, -7.7926], { name: "Point A" }),
  point([110.3647, -7.8052], { name: "Point B" }),
  point([110.3742, -7.783], { name: "Point C" }),
  point([110.3862, -7.797], { name: "Point D" }),
  point([110.3553, -7.7893], { name: "Point E" }),
]);
```

Turf's `point` and `featureCollection` functions produce valid GeoJSON, so you don't have to write the structure by hand.

## 4. Source and layer

MapLibre separates the data (source) from how it's drawn (layer). Add them after the map has finished loading.

```ts
map.on("load", () => {
  map.addSource("places", { type: "geojson", data: places });
  map.addLayer({
    id: "places",
    type: "circle",
    source: "places",
    paint: {
      "circle-radius": 8,
      "circle-color": "#2563eb",
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
    },
  });
});
```

Calling `addSource` before the `load` event causes an error because the style isn't ready yet.

## 5. Popup when a point is clicked

```ts
map.on("click", "places", (e) => {
  const feature = e.features?.[0];
  if (!feature || feature.geometry.type !== "Point") return;

  new maplibregl.Popup()
    .setLngLat(feature.geometry.coordinates as [number, number])
    .setText(feature.properties.name)
    .addTo(map);
});

map.on("mouseenter", "places", () => {
  map.getCanvas().style.cursor = "pointer";
});
map.on("mouseleave", "places", () => {
  map.getCanvas().style.cursor = "";
});
```

Use `setText`, not `setHTML`, for content that comes from data. That way text containing HTML tags won't be executed.

## 6. Radius buffer with Turf

When the map is clicked, we create a circle, find the points inside it, then work out the nearest one.

```ts
const area = circle(center, radiusKm, { units: "kilometers" });
const inside = pointsWithinPolygon(places, area);
const nearest = nearestPoint(point(center), places);
const km = distance(point(center), nearest, { units: "kilometers" });
```

- `circle` creates a circular polygon with its radius in real distance units
- `pointsWithinPolygon` filters the points that fall inside the polygon
- `nearestPoint` finds the closest point, even if it lies outside the radius
- `distance` calculates the straight line distance on the earth's surface

Remember, this is a straight line distance, not the distance traveled by road. For road routes you need a routing service.

## 7. Update the layer

We don't create a new layer on every click. We just replace the source data with `setData`. To highlight the selected points, change the color property with `setPaintProperty` using an expression.

```ts
map.setPaintProperty("places", "circle-color", [
  "case",
  ["in", ["get", "name"], ["literal", names]],
  "#dc2626",
  "#2563eb",
]);
```

In other words, if the point's name is in the `names` list, color it red, otherwise blue.

## Full code

`index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Radius Map</title>
  </head>
  <body>
    <div id="panel">
      <label for="radius">Radius: <span id="radius-label">1</span> km</label>
      <input id="radius" type="range" min="0.5" max="3" step="0.1" value="1" />
      <p id="info">Click the map to start.</p>
    </div>
    <div id="map"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

`src/style.css`

```css
body {
  margin: 0;
  font-family: system-ui, sans-serif;
}
#map {
  height: 100vh;
}
#panel {
  position: absolute;
  z-index: 1;
  top: 12px;
  left: 12px;
  width: 240px;
  padding: 12px;
  background: #fff;
  border: 1px solid #999;
}
```

`src/places.ts`

```ts
import { featureCollection, point } from "@turf/turf";

export const places = featureCollection([
  point([110.3658, -7.7926], { name: "Point A" }),
  point([110.3647, -7.8052], { name: "Point B" }),
  point([110.3742, -7.783], { name: "Point C" }),
  point([110.3862, -7.797], { name: "Point D" }),
  point([110.3553, -7.7893], { name: "Point E" }),
]);
```

`src/main.ts`

```ts
import {
  circle,
  distance,
  featureCollection,
  nearestPoint,
  point,
  pointsWithinPolygon,
} from "@turf/turf";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { places } from "./places";
import "./style.css";

maplibregl.setWorkerUrl(workerUrl);

const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty",
  center: [110.3695, -7.7956],
  zoom: 13,
});

map.addControl(new maplibregl.NavigationControl(), "top-right");
map.addControl(new maplibregl.ScaleControl(), "bottom-left");

const slider = document.querySelector<HTMLInputElement>("#radius")!;
const radiusLabel = document.querySelector<HTMLSpanElement>("#radius-label")!;
const info = document.querySelector<HTMLParagraphElement>("#info")!;

let center: [number, number] | null = null;

function update() {
  const radiusKm = Number(slider.value);
  radiusLabel.textContent = slider.value;
  const source = map.getSource<maplibregl.GeoJSONSource>("area");
  if (!center || !source) return;

  const area = circle(center, radiusKm, { units: "kilometers" });
  source.setData(area);

  const inside = pointsWithinPolygon(places, area);
  const names = inside.features.map((f) => f.properties!.name as string);
  map.setPaintProperty("places", "circle-color", [
    "case",
    ["in", ["get", "name"], ["literal", names]],
    "#dc2626",
    "#2563eb",
  ]);

  const nearest = nearestPoint(point(center), places);
  const km = distance(point(center), nearest, { units: "kilometers" });
  info.textContent =
    `${names.length} points within the radius. ` +
    `Nearest: ${nearest.properties.name} (${km.toFixed(2)} km).`;
}

map.on("load", () => {
  map.addSource("area", { type: "geojson", data: featureCollection([]) });
  map.addLayer({
    id: "area",
    type: "fill",
    source: "area",
    paint: { "fill-color": "#2563eb", "fill-opacity": 0.15 },
  });

  map.addSource("places", { type: "geojson", data: places });
  map.addLayer({
    id: "places",
    type: "circle",
    source: "places",
    paint: {
      "circle-radius": 8,
      "circle-color": "#2563eb",
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
    },
  });
});

map.on("click", (e) => {
  center = [e.lngLat.lng, e.lngLat.lat];
  update();
});

map.on("click", "places", (e) => {
  const feature = e.features?.[0];
  if (!feature || feature.geometry.type !== "Point") return;

  new maplibregl.Popup()
    .setLngLat(feature.geometry.coordinates as [number, number])
    .setText(feature.properties.name)
    .addTo(map);
});

map.on("mouseenter", "places", () => {
  map.getCanvas().style.cursor = "pointer";
});
map.on("mouseleave", "places", () => {
  map.getCanvas().style.cursor = "";
});

slider.addEventListener("input", update);
```

Run `npm run dev`, click the map, then drag the slider. To check the production result, run `npm run build` and `npm run preview`.

The `area` layer is added first so it sits below the points. The order of `addLayer` decides the stacking order.

## Common errors

**The map is blank and the console mentions the worker**. `setWorkerUrl` hasn't been called, or the worker import doesn't use `?worker&url`.

**The map doesn't appear at all and there's no error**. The `#map` element has no height.

**Points show up in the wrong place or aren't visible**. Longitude and latitude are swapped. In Indonesia, longitude is around 95 to 141.

**`Style is not done loading`**. `addSource` or `addLayer` was called outside the `load` event.

**`Source "places" already exists`**. Source IDs must be unique. To update data, use `setData` and don't `addSource` again.

## Summary

You've set up MapLibre, shown GeoJSON as a layer, added a popup, and done a simple analysis with Turf. Next you can load GeoJSON from an API, enable clustering on the source, or calculate polygon area with Turf's `area`.

Thanks for stopping by, I hope it helps.

## References

- [MapLibre GL JS documentation](https://maplibre.org/maplibre-gl-js/docs/)
- [MapLibre GL JS examples](https://maplibre.org/maplibre-gl-js/docs/examples/)
- [MapLibre Style Spec](https://maplibre.org/maplibre-style-spec/)
- [Turf.js documentation](https://turfjs.org/)
- [OpenFreeMap](https://openfreemap.org/)
