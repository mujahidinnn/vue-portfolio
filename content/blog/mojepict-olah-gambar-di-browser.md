---
title: "Mojepict, Mengolah Gambar dan Peta Langsung di Browser"
description: Teknik client-side di Mojepict, dari hapus background dengan model AI, encode AVIF lewat WASM, merakit file ICO byte per byte, sampai editor poligon GeoJSON.
date: 2026-12-03
thumbnail: /blog/mojepict-olah-gambar-di-browser.webp
---

Mojepict adalah kumpulan tool web yang saya buat dengan Next.js, yaitu olah gambar, PDF, konverter, generator, editor peta, dan banyak lagi. Hampir semua pemrosesan file terjadi di browser lewat Web API, Canvas, dan WASM. Pengecualiannya mode opsional "AI Enhanced" di Remove Background dan Image Compressor, yang memakai API pihak ketiga lewat route server.

Di tulisan ini saya bahas beberapa teknik client-side yang menurut saya paling menarik.

## 1. Hapus background di perangkat sendiri

Mode lokal Remove Background memakai `@imgly/background-removal`. Library-nya baru di-import ketika tombol proses ditekan, jadi tidak ikut membebani muatan awal halaman.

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
  // ...callback progress
});
```

Modelnya diunduh dari CDN img.ly, tetapi gambarnya tetap diproses di perangkat.

Ada konsekuensi yang harus ditangani di UI. Tanpa WebGPU, inferensi berjalan di main thread dan halaman bisa terasa macet. Karena itu, sebelum mulai, kode memberi jeda 50 ms supaya overlay peringatan sempat tergambar.

```ts
// Let the "may be unresponsive" overlay paint before local inference blocks the main thread.
await new Promise((r) => setTimeout(r, 50));
```

Mode AI mengirim file ke `/api/remove-bg`, yang meneruskannya ke remove.bg dengan API key yang hanya ada di server. Kalau fitur itu belum dikonfigurasi (status 503), halaman memberi tahu lewat toast, pindah ke mode lokal, lalu langsung memprosesnya.

## 2. AVIF lewat WASM

Konverter gambar mengandalkan `canvas.toBlob` untuk JPG, PNG, dan WebP. Satu detail kecil. JPEG tidak punya alpha, jadi canvas diisi putih dulu supaya piksel transparan tidak berubah hitam.

AVIF beda cerita. Canvas tidak bisa diandalkan untuk meng-encode-nya, sehingga `ImageData` dikirim ke encoder WASM dari `@jsquash/avif`. Fungsi `encode()` bawaannya otomatis memilih codec multi-thread kalau browser mengaku mendukung thread. Padahal codec itu butuh cross-origin isolation (header COOP/COEP) yang tidak dipasang situs ini, dan ketidakcocokannya membuat tab crash. Solusinya, codec single-thread di-import langsung.

```ts
async function getModule() {
  if (!modulePromise) {
    const { default: moduleFactory } = await import("@jsquash/avif/codec/enc/avif_enc.js");
    modulePromise = initEmscriptenModule(moduleFactory);
  }
  return modulePromise;
}
```

Yang disimpan adalah promise-nya, jadi modul hanya diinisialisasi sekali.

## 3. Merakit file ICO sendiri

Format ICO boleh berisi frame PNG mentah. Artinya tidak perlu library, yaitu cukup header 6 byte, satu entri direktori 16 byte per frame, lalu data PNG-nya.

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

Lebar dan tinggi hanya satu byte, jadi ukuran 256 ditulis sebagai `0`. Di konverter, gambar digambar ke kanvas 256×256 dengan letterbox supaya rasionya tidak gepeng.

Soal SVG, konverter hanya membungkus gambar raster di dalam elemen `<image>`. Untuk vektorisasi sungguhan ada tool terpisah, SVG Tracer, yang memakai `imagetracerjs` dengan 16 warna.

## 4. Editor peta dan poligon

Map Editor menggabungkan Leaflet, Geoman untuk menggambar, dan Turf untuk perhitungan. Hambatan pertamanya soal modul. Build Geoman mengharapkan variabel global `L`. Jawabannya file kecil yang di-import **sebelum** Geoman.

```ts
import L from "leaflet";

if (typeof window !== "undefined") {
  (window as typeof window & { L?: typeof L }).L = L;
}

export default L;
```

Ini bekerja karena modul ESM dievaluasi sesuai urutan deklarasi import.

Setiap bentuk yang digambar diukur, yaitu garis mendapat jarak, poligon mendapat luas dan keliling, lingkaran dihitung dari radiusnya. Menggabungkan poligon terpilih cukup dengan `union` dari Turf.

```ts
const merged = union(featureCollection(features));
if (!merged) throw new Error("union returned null");
layers.forEach((l) => featureGroupRef.current?.removeLayer(l));
const newLayer = L.geoJSON(merged).getLayers()[0];
```

Layer lama baru dihapus setelah hasil gabungan benar-benar ada. Prinsip serupa dipakai saat import. GeoJSON divalidasi dan di-parse dulu, baru isi peta diganti. JSON yang salah di editor teks tidak akan menghapus gambar yang sudah ada.

Untuk "split", saya memanfaatkan mode cut Geoman. Gambar bentuk yang memotong poligon, lalu selisihnya menjadi hasil. Dua potongan itu kembali sebagai satu fitur MultiPolygon, yang tetap GeoJSON valid. Gambar juga bisa ditempel sebagai overlay, dengan persegi putus-putus sebagai pegangan untuk menggeser dan mengubah ukurannya.

## Pelajaran

- Dynamic `import()` cocok untuk dependensi berat yang hanya dipakai saat tombol tertentu ditekan.
- Kalau pekerjaan bisa memblokir main thread, katakan ke pengguna, dan beri browser kesempatan menggambar pesannya dulu.
- Deteksi fitur bawaan library belum tentu cocok dengan konfigurasi header situs. Kadang memilih codec secara eksplisit lebih aman.
- Format biner sederhana seperti ICO bisa ditulis dengan `DataView` tanpa dependensi tambahan.
- Operasi yang mengganti data sebaiknya berhasil dulu, baru menghapus yang lama.

## Baca juga

- [CV builder di browser tanpa server](/blog/cv-builder-di-browser-tanpa-server)
- [Sakifi, platform referensi transaksi syariah](/blog/sakifi-platform-referensi-syariah)
