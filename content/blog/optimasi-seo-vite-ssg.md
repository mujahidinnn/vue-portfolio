---
title: "Optimasi SEO untuk Situs Vue, Dari SPA ke Halaman Statis"
description: Prerender dengan vite-ssg, title dan canonical per halaman, sitemap, data pratinjau sosial, dan gambar yang tidak menggeser layout.
date: 2026-12-16
thumbnail: /blog/optimasi-seo-vite-ssg.webp
---

Di tutorial ini kamu akan membangun situs Vue kecil berisi beranda, halaman tentang, dan beberapa artikel. Setiap rute menjadi file HTML lengkap saat build, punya title, description, canonical, serta data pratinjau sendiri, dan situsnya memiliki `sitemap.xml` yang dibuat otomatis.

SPA biasa mengirim HTML yang hampir kosong. Hanya sebuah `<div id="app">`. Mesin pencari bisa menjalankan JavaScript, tetapi prosesnya tambahan, dan banyak layanan pratinjau tautan tidak menjalankannya sama sekali. *Static Site Generation* (SSG) merender halaman saat build, sehingga isi sudah ada di HTML sejak awal. Portofolio ini memakai pendekatan tersebut dengan `vite-ssg`.

## Prasyarat

- Node.js versi LTS terbaru dan npm.
- Dasar Vue 3 dengan `<script setup>`.
- Paham dasar Vue Router.

## 1. Siapkan proyek

```bash
npm create vite@latest seo-demo -- --template vue-ts
cd seo-demo
npm install
npm install vue-router@4
npm install -D vite-ssg
```

Lalu ganti script build di `package.json`.

```json
"build": "vue-tsc -b && vite-ssg build"
```

`vite-ssg` menjalankan build Vite biasa, lalu merender setiap rute di Node.js dan menyimpannya sebagai HTML. `vite` untuk development tetap seperti biasa.

## 2. Satu sumber data untuk konten dan SEO

Buat `src/seo.ts`.

```ts
export const origin = "https://contoh.com";

export const artikel = [
  { slug: "mengenal-ssg", judul: "Mengenal SSG", ringkasan: "Apa itu static site generation.", tanggal: "2026-01-10" },
  { slug: "gambar-cepat", judul: "Gambar yang Cepat", ringkasan: "Format dan ukuran gambar untuk web.", tanggal: "2026-02-05" },
];

export const pages: Record<string, { title: string; description: string }> = {
  "/": { title: "Beranda | Contoh", description: "Catatan seputar pengembangan web." },
  "/tentang": { title: "Tentang | Contoh", description: "Tentang situs Contoh." },
  ...Object.fromEntries(
    artikel.map((a) => [
      `/artikel/${a.slug}`,
      { title: `${a.judul} | Contoh`, description: a.ringkasan },
    ]),
  ),
};
```

Daftar ini dipakai untuk halaman, metadata, dan sitemap, sehingga artikel baru tidak mungkin ada di satu tempat tetapi tertinggal di tempat lain. Ganti `origin` dengan domainmu.

## 3. Buat halaman

Buat `src/pages/Beranda.vue`.

```vue
<script setup lang="ts">
import { artikel } from "../seo";
</script>

<template>
  <h1>Artikel Terbaru</h1>
  <ul>
    <li v-for="a in artikel" :key="a.slug">
      <RouterLink :to="`/artikel/${a.slug}`">{{ a.judul }}</RouterLink>
    </li>
  </ul>
</template>
```

`src/pages/Tentang.vue`.

```vue
<template>
  <h1>Tentang</h1>
  <p>Situs contoh untuk belajar SSG.</p>
</template>
```

`src/pages/Artikel.vue`.

```vue
<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { artikel } from "../seo";

const route = useRoute();
const data = computed(() => artikel.find((a) => a.slug === route.params.slug));
</script>

<template>
  <article v-if="data">
    <h1>{{ data.judul }}</h1>
    <p>{{ data.ringkasan }}</p>
  </article>
  <h1 v-else>Artikel tidak ditemukan</h1>
</template>
```

Setiap halaman punya tepat satu `h1`, dan navigasi memakai `RouterLink` yang menghasilkan `<a href>` sungguhan sehingga bisa diikuti perayap.

## 4. Ganti titik masuk dengan ViteSSG

Ganti `src/App.vue`.

```vue
<template>
  <nav>
    <RouterLink to="/">Beranda</RouterLink>
    <RouterLink to="/tentang">Tentang</RouterLink>
  </nav>
  <main>
    <RouterView />
  </main>
</template>
```

Lalu `src/main.ts`.

```ts
import { ViteSSG } from "vite-ssg";
import App from "./App.vue";
import Artikel from "./pages/Artikel.vue";
import Beranda from "./pages/Beranda.vue";
import Tentang from "./pages/Tentang.vue";
import { pages } from "./seo";
import "./style.css";

const routes = [
  { path: "/", component: Beranda },
  { path: "/tentang", component: Tentang },
  { path: "/artikel/:slug", component: Artikel },
];

export const createApp = ViteSSG(App, { routes }, ({ router, isClient }) => {
  if (!isClient) return;
  router.afterEach((to) => {
    const page = pages[to.path];
    if (!page) return;
    document.title = page.title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", page.description);
  });
});
```

`ViteSSG` membuat app dan router, jadi kamu tidak memanggil `mount` sendiri. `router.afterEach` menjaga title tetap benar saat pengguna berpindah halaman tanpa memuat ulang. Bagian ini hanya berjalan di browser, karena di Node.js tidak ada `document`.

## 5. Siapkan template HTML

Ganti `index.html`.

```html
<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Contoh</title>
    <meta name="description" content="Contoh" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Contoh" />
    <meta property="og:description" content="Contoh" />
    <meta property="og:url" content="Contoh" />
    <meta property="og:image" content="https://contoh.com/og.jpg" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

Tag Open Graph dipakai WhatsApp, LinkedIn, dan layanan lain untuk membuat pratinjau. Gambarnya harus beralamat absolut; letakkan `og.jpg` berukuran sekitar 1200×630 di folder `public/`.

## 6. Isi metadata dan buat sitemap saat build

Ini versi lengkap `vite.config.ts`.

```ts
import { writeFileSync } from "node:fs";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import type { ViteSSGOptions } from "vite-ssg";
import { origin, pages } from "./src/seo.ts";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const ssgOptions: ViteSSGOptions = {
  dirStyle: "nested",
  includedRoutes: () => Object.keys(pages),
  onPageRendered(route, html) {
    const page = pages[route];
    if (!page) return html;
    const url = `${origin}${route}`;
    const meta: Record<string, string> = {
      description: page.description,
      "og:title": page.title,
      "og:description": page.description,
      "og:url": url,
    };

    return html
      .replace(/<html lang="[^"]*"/, '<html lang="id"')
      .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(page.title)}</title>`)
      .replace(
        /(<meta\s+(?:name|property)="([^"]+)"\s+content=")[^"]*"/g,
        (tag, awal, kunci) => (meta[kunci] ? `${awal}${esc(meta[kunci])}"` : tag),
      )
      .replace("</head>", () => `<link rel="canonical" href="${url}" /></head>`);
  },
  onFinished() {
    const urls = Object.keys(pages)
      .map((path) => `  <url><loc>${origin}${path}</loc></url>`)
      .join("\n");
    writeFileSync(
      "dist/sitemap.xml",
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    );
  },
};

export default defineConfig({
  plugins: [vue()],
  ssgOptions,
});
```

`includedRoutes` penting karena `vite-ssg` tidak bisa menebak isi `:slug`; kita memberinya daftar rute konkret. `dirStyle: "nested"` menghasilkan `tentang/index.html`, yang dilayani rapi oleh kebanyakan hosting statis. `onPageRendered` mengisi metadata dan menambahkan canonical. `vite-ssg` mengelola `<head>` dengan Unhead, yang memasang `lang="en"` secara bawaan, sehingga bahasanya dikembalikan ke `id` di sini. Karena alasan serupa, tag meta di `index.html` diberi isi sementara. Tag dengan `content` kosong dibuang saat render. Semua nilai di-escape agar tanda kutip di judul tidak merusak HTML. Tag canonical memberi tahu mesin pencari alamat utama sebuah halaman.

Tambahkan `public/robots.txt`.

```text
User-agent: *
Allow: /

Sitemap: https://contoh.com/sitemap.xml
```

## 7. Rawat gambar

Metadata saja tidak cukup jika halaman terasa lambat atau bergeser saat dimuat.

```html
<img src="/foto.webp" alt="Tampilan dashboard" width="1200" height="675" loading="lazy" />
```

`width` dan `height` membuat browser menyediakan ruang sebelum gambar terunduh. Pakai `loading="lazy"` hanya untuk gambar di bawah layar pertama, bukan gambar utama di atas. Gunakan WebP atau AVIF untuk isi halaman, dan JPG atau PNG untuk gambar pratinjau sosial.

## 8. Periksa hasil build

```bash
npm run build
npm run preview
```

Buka `dist/artikel/mengenal-ssg/index.html`. Judul artikel, isi `h1`, description, dan canonical harus sudah ada di file, tanpa menjalankan JavaScript. Lalu jalankan Lighthouse pada hasil build, bukan dev server, dan daftarkan sitemap di Google Search Console.

## Error yang sering muncul

**`window is not defined` saat build.** Komponen mengakses API browser saat dirender di Node.js. Pindahkan ke `onMounted`, atau periksa `isClient`.

**Halaman artikel tidak muncul di `dist`.** Rute dinamis belum masuk `includedRoutes`.

**Peringatan hydration mismatch.** HTML server berbeda dari render pertama di browser, misalnya karena `Math.random()` atau `new Date()` di template.

**Refresh halaman menghasilkan 404.** Pastikan hosting melayani `index.html` di dalam folder. Untuk alamat yang memang tidak ada, sediakan halaman `404.html`.

## Rangkuman

Prerender membuat konten tersedia di HTML, satu daftar data menjaga halaman, metadata, dan sitemap tetap selaras, dan atribut gambar yang benar mencegah layout bergeser. SEO teknis hanya membuka jalan; yang membuat halaman dicari tetap isinya.

## Referensi

- [vite-ssg di GitHub](https://github.com/antfu-collective/vite-ssg)
- [Vue, Server-Side Rendering](https://vuejs.org/guide/scaling-up/ssr.html)
- [Google Search Central, JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)
- [Google Search Central, Sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview)
- [The Open Graph protocol](https://ogp.me/)
