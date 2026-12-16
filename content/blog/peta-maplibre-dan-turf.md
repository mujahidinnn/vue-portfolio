---
title: "Peta Interaktif dengan MapLibre GL JS dan Turf.js"
description: Tutorial membuat peta web dengan layer GeoJSON, popup, klik untuk menaruh titik, buffer radius, dan perhitungan jarak memakai Turf.js.
date: 2026-12-16
thumbnail: /blog/peta-maplibre-dan-turf.webp
---

MapLibre GL JS menampilkan peta vektor dengan WebGL, sedangkan Turf.js menghitung geometri di browser. Digabung, keduanya cukup untuk menjawab pertanyaan seperti "tempat mana saja yang ada dalam radius 1 km dari titik ini?". Itulah yang akan kita buat.

## Tujuan

- Menampilkan peta dengan kontrol zoom dan skala
- Menampilkan titik GeoJSON beserta popup
- Klik di peta untuk membuat lingkaran radius
- Menyorot titik yang masuk radius dan menampilkan yang terdekat

## Prasyarat

- Node.js versi LTS terbaru
- Dasar JavaScript atau TypeScript
- Browser yang mendukung WebGL2

Kita memakai TypeScript tanpa framework supaya fokus pada petanya. Konsepnya sama kalau nanti kamu pindahkan ke Vue atau React.

## Langkah 1: Buat proyek

```bash
npm create vite@latest peta-radius -- --template vanilla-ts
cd peta-radius
npm install
npm install maplibre-gl @turf/turf
```

Ganti isi `index.html` agar punya wadah peta dan panel kecil:

```html
<div id="panel">
  <label for="radius">Radius: <span id="radius-label">1</span> km</label>
  <input id="radius" type="range" min="0.5" max="3" step="0.1" value="1" />
  <p id="info">Klik peta untuk memulai.</p>
</div>
<div id="map"></div>
```

Hapus juga file contoh yang tidak dipakai, yaitu `src/counter.ts` dan folder `src/assets`.

## Langkah 2: Tampilkan peta

Isi `src/main.ts`:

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

Ada tiga hal yang perlu kamu perhatikan.

- Urutan koordinat di MapLibre dan GeoJSON adalah `[longitude, latitude]`, kebalikan dari yang biasa disalin dari aplikasi peta.
- MapLibre memproses data di Web Worker. Dengan Vite, alamat worker perlu diberikan lewat `setWorkerUrl`, dan akhiran `?worker&url` memastikan worker ikut di-bundle.
- Wadah peta harus punya tinggi. Kalau tingginya nol, peta tidak terlihat.

Style `demotiles` hanya berisi garis batas negara, sehingga di zoom kota akan tampak polos. Agar jalan terlihat, ganti dengan style dari OpenFreeMap:

```ts
style: "https://tiles.openfreemap.org/styles/liberty",
```

Periksa ketentuan pemakaian penyedia peta sebelum dipakai di produksi.

## Langkah 3: Siapkan data GeoJSON

Buat `src/places.ts`. Koordinatnya contoh di sekitar pusat kota Yogyakarta, cukup untuk latihan.

```ts
import { featureCollection, point } from "@turf/turf";

export const places = featureCollection([
  point([110.3658, -7.7926], { name: "Titik A" }),
  point([110.3647, -7.8052], { name: "Titik B" }),
  point([110.3742, -7.783], { name: "Titik C" }),
  point([110.3862, -7.797], { name: "Titik D" }),
  point([110.3553, -7.7893], { name: "Titik E" }),
]);
```

Fungsi `point` dan `featureCollection` dari Turf menghasilkan GeoJSON yang valid, jadi kamu tidak perlu menulis strukturnya manual.

## Langkah 4: Source dan layer

MapLibre memisahkan data (source) dari cara menggambarnya (layer). Tambahkan setelah peta selesai dimuat:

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

Memanggil `addSource` sebelum event `load` akan menimbulkan error karena style belum siap.

## Langkah 5: Popup saat titik diklik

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

Pakai `setText`, bukan `setHTML`, untuk isi yang berasal dari data. Dengan begitu teks berisi tag HTML tidak akan dijalankan.

## Langkah 6: Buffer radius dengan Turf

Saat peta diklik, kita buat lingkaran, mencari titik di dalamnya, lalu menentukan yang terdekat.

```ts
const area = circle(center, radiusKm, { units: "kilometers" });
const inside = pointsWithinPolygon(places, area);
const nearest = nearestPoint(point(center), places);
const km = distance(point(center), nearest, { units: "kilometers" });
```

- `circle` membuat poligon berbentuk lingkaran dengan jari-jari dalam satuan jarak sebenarnya
- `pointsWithinPolygon` menyaring titik yang berada di dalam poligon
- `nearestPoint` mencari titik terdekat, walaupun letaknya di luar radius
- `distance` menghitung jarak garis lurus di permukaan bumi

Ingat, ini jarak garis lurus, bukan jarak tempuh lewat jalan. Untuk rute jalan kamu butuh layanan routing.

## Langkah 7: Perbarui layer

Kita tidak membuat layer baru setiap klik. Cukup ganti data source dengan `setData`. Untuk menyorot titik terpilih, ubah properti warna dengan `setPaintProperty` memakai expression:

```ts
map.setPaintProperty("places", "circle-color", [
  "case",
  ["in", ["get", "name"], ["literal", names]],
  "#dc2626",
  "#2563eb",
]);
```

Artinya: kalau nama titik ada di daftar `names`, warnai merah, selain itu biru.

## Kode lengkap

`index.html`

```html
<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Peta Radius</title>
  </head>
  <body>
    <div id="panel">
      <label for="radius">Radius: <span id="radius-label">1</span> km</label>
      <input id="radius" type="range" min="0.5" max="3" step="0.1" value="1" />
      <p id="info">Klik peta untuk memulai.</p>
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
  point([110.3658, -7.7926], { name: "Titik A" }),
  point([110.3647, -7.8052], { name: "Titik B" }),
  point([110.3742, -7.783], { name: "Titik C" }),
  point([110.3862, -7.797], { name: "Titik D" }),
  point([110.3553, -7.7893], { name: "Titik E" }),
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
    `${names.length} titik dalam radius. ` +
    `Terdekat: ${nearest.properties.name} (${km.toFixed(2)} km).`;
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

Jalankan `npm run dev`, klik peta, lalu geser slider. Untuk memeriksa hasil produksi, jalankan `npm run build` dan `npm run preview`.

Layer `area` ditambahkan lebih dulu agar berada di bawah titik. Urutan `addLayer` menentukan urutan tumpukan.

## Error yang sering muncul

**Peta kosong dan console menyebut worker**. `setWorkerUrl` belum dipanggil, atau import worker tidak memakai `?worker&url`.

**Peta tidak muncul sama sekali tanpa error**. Elemen `#map` tidak punya tinggi.

**Titik muncul di tempat yang salah atau tidak terlihat**. Longitude dan latitude terbalik. Di Indonesia, longitude sekitar 95 sampai 141.

**`Style is not done loading`**. `addSource` atau `addLayer` dipanggil di luar event `load`.

**`Source "places" already exists`**. ID source harus unik. Untuk memperbarui data, pakai `setData`, jangan `addSource` lagi.

## Ringkasan

Kamu sudah memasang MapLibre, menampilkan GeoJSON sebagai layer, menambahkan popup, dan melakukan analisis sederhana dengan Turf. Berikutnya kamu bisa memuat GeoJSON dari API, mengaktifkan clustering pada source, atau menghitung luas poligon dengan `area` dari Turf.

Terima kasih sudah mampir, semoga bermanfaat.

## Referensi

- [Dokumentasi MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/)
- [Contoh MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/examples/)
- [MapLibre Style Spec](https://maplibre.org/maplibre-style-spec/)
- [Dokumentasi Turf.js](https://turfjs.org/)
- [OpenFreeMap](https://openfreemap.org/)
