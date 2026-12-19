---
title: "Mojepict, Processing Images and Maps Right in the Browser"
description: Client-side techniques in Mojepict, from removing backgrounds with an AI model and encoding AVIF through WASM to assembling an ICO file byte by byte and a GeoJSON polygon editor.
date: 2026-12-03
thumbnail: /blog/mojepict-olah-gambar-di-browser.webp
---

Mojepict is a collection of web tools I built with Next.js, covering image and PDF processing, converters, generators, a map editor, and much more. Almost all file processing happens in the browser through Web APIs, Canvas, and WASM. The exception is the optional "AI Enhanced" mode in Remove Background and Image Compressor, which uses a third-party API through a server route.

In this post I go through a few of the client-side techniques I find most interesting.

## 1. Removing backgrounds on your own device

The local mode of Remove Background uses `@imgly/background-removal`. The library is only imported when the process button is pressed, so it doesn't weigh down the initial page payload.

```ts
const imgly = await import("@imgly/background-removal");
const removeFn = (imgly.default ||
  (imgly as any).removeBackground) as any;
const env = (imgly as any).env;
if (env) env.wasm.numThreads = 1;

// Inference only moves to a worker when WebGPU is available (imgly ignores proxyToWorker on WASM).
const blob = await removeFn(inputImage, {
  debug: process.env.NODE_ENV !== "production",
  device: "gpu",
  proxyToWorker: true,
  model: "isnet_fp16",
  // ...progress callback
});
```

The model is downloaded from the img.ly CDN, but the image itself is still processed on the device.

There is a consequence the UI has to handle. Without WebGPU, inference runs on the main thread and the page can feel stuck. So before starting, the code waits 50 ms to let the warning overlay get painted.

```ts
// Let the "may be unresponsive" overlay paint before local inference blocks the main thread.
await new Promise((r) => setTimeout(r, 50));
```

The AI mode sends the file to `/api/remove-bg`, which forwards it to remove.bg with an API key that only exists on the server. If that feature isn't configured yet (status 503), the page tells the user through a toast, switches to local mode, and processes the file right away.

## 2. AVIF through WASM

The image converter relies on `canvas.toBlob` for JPG, PNG, and WebP. One small detail. JPEG has no alpha, so the canvas is filled with white first so transparent pixels don't turn black.

AVIF is a different story. The canvas can't be relied on to encode it, so the `ImageData` is sent to the WASM encoder from `@jsquash/avif`. Its default `encode()` function automatically picks the multi-threaded codec if the browser claims to support threads. But that codec needs cross-origin isolation (COOP/COEP headers), which this site doesn't set, and the mismatch crashes the tab. The solution is to import the single-thread codec directly.

```ts
async function getModule() {
  if (!modulePromise) {
    const { default: moduleFactory } = await import("@jsquash/avif/codec/enc/avif_enc.js");
    modulePromise = initEmscriptenModule(moduleFactory);
  }
  return modulePromise;
}
```

What gets stored is the promise, so the module is only initialized once.

## 3. Assembling an ICO file by hand

The ICO format may contain raw PNG frames. That means no library is needed, just a 6-byte header, one 16-byte directory entry per frame, and then the PNG data.

```ts
view.setUint16(0, 0, true);
view.setUint16(2, 1, true);
view.setUint16(4, frames.length, true);

let offset = headerSize;
frames.forEach((f, i) => {
  const entry = 6 + i * 16;
  buf[entry] = f.size >= 256 ? 0 : f.size;
  buf[entry + 1] = f.size >= 256 ? 0 : f.size;
  // ...
  view.setUint32(entry + 8, f.data.length, true);
  view.setUint32(entry + 12, offset, true);
  buf.set(f.data, offset);
  offset += f.data.length;
});
```

Width and height are only one byte each, so a size of 256 is written as `0`. In the converter, the image is drawn onto a 256×256 canvas with letterboxing so the ratio doesn't get squashed.

As for SVG, the converter only wraps the raster image inside an `<image>` element. For real vectorization there is a separate tool, SVG Tracer, which uses `imagetracerjs` with 16 colors.

## 4. The map and polygon editor

Map Editor combines Leaflet, Geoman for drawing, and Turf for calculations. The first obstacle was about modules. Geoman's build expects a global `L` variable. The answer is a small file that is imported **before** Geoman.

```ts
import L from "leaflet";

if (typeof window !== "undefined") {
  (window as typeof window & { L?: typeof L }).L = L;
}

export default L;
```

This works because ESM modules are evaluated in the order the imports are declared.

Every drawn shape gets measured. A line gets its distance, a polygon gets its area and perimeter, and a circle is calculated from its radius. Merging the selected polygons takes just Turf's `union`.

```ts
const merged = union(featureCollection(features));
if (!merged) throw new Error("union returned null");
layers.forEach((l) => featureGroupRef.current?.removeLayer(l));
const newLayer = L.geoJSON(merged).getLayers()[0];
```

The old layers are only removed after the merged result really exists. A similar principle is used on import. The GeoJSON is validated and parsed first, and only then is the map's content replaced. Broken JSON in the text editor won't wipe out the drawing that is already there.

For "split", I make use of Geoman's cut mode. Draw a shape that cuts through a polygon, and the difference becomes the result. The two pieces come back as a single MultiPolygon feature, which is still valid GeoJSON. Images can also be pasted as an overlay, with a dashed square as the handle for moving and resizing them.

## Lessons

- Dynamic `import()` suits heavy dependencies that are only used when a certain button is pressed.
- If a job can block the main thread, tell the user, and give the browser a chance to paint the message first.
- A library's built-in feature detection doesn't necessarily match the site's header configuration. Sometimes choosing a codec explicitly is safer.
- A simple binary format like ICO can be written with `DataView` without extra dependencies.
- An operation that replaces data should succeed first, and only then remove the old data.

## Read also

- [A CV builder in the browser without a server](/blog/cv-builder-di-browser-tanpa-server)
- [Sakifi, a reference platform for sharia transactions](/blog/sakifi-platform-referensi-syariah)
