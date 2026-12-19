---
title: "SEO Optimization for Vue Sites, From SPA to Static Pages"
description: Prerendering with vite-ssg, a title and canonical per page, a sitemap, social preview data, and images that don't shift the layout.
date: 2026-12-16
thumbnail: /blog/optimasi-seo-vite-ssg.webp
---

In this tutorial you will build a small Vue site with a home page, an about page, and a few articles. Every route becomes a complete HTML file at build time, with its own title, description, canonical, and preview data, and the site gets a `sitemap.xml` that is generated automatically.

A regular SPA sends almost empty HTML. Just a `<div id="app">`. Search engines can run JavaScript, but that's an extra step, and many link preview services don't run it at all. *Static Site Generation* (SSG) renders pages at build time, so the content is in the HTML from the start. This portfolio uses that approach with `vite-ssg`.

## Prerequisites

- The latest Node.js LTS and npm.
- Vue 3 basics with `<script setup>`.
- Basic knowledge of Vue Router.

## 1. Set up the project

```bash
npm create vite@latest seo-demo -- --template vue-ts
cd seo-demo
npm install
npm install vue-router@4
npm install -D vite-ssg
```

Then replace the build script in `package.json`.

```json
"build": "vue-tsc -b && vite-ssg build"
```

`vite-ssg` runs a regular Vite build, then renders every route in Node.js and saves it as HTML. `vite` for development stays the same as usual.

## 2. One data source for content and SEO

Create `src/seo.ts`.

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

This list is used for the pages, the metadata, and the sitemap, so a new article can't exist in one place and be missing from another. Replace `origin` with your own domain.

## 3. Create the pages

Create `src/pages/Beranda.vue`.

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

Every page has exactly one `h1`, and navigation uses `RouterLink`, which produces a real `<a href>` so crawlers can follow it.

## 4. Replace the entry point with ViteSSG

Replace `src/App.vue`.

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

Then `src/main.ts`.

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

`ViteSSG` creates the app and the router, so you don't call `mount` yourself. `router.afterEach` keeps the title correct when the user moves between pages without a reload. This part only runs in the browser, because there is no `document` in Node.js.

## 5. Prepare the HTML template

Replace `index.html`.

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

Open Graph tags are used by WhatsApp, LinkedIn, and other services to build previews. The image must have an absolute address; put an `og.jpg` of about 1200×630 in the `public/` folder.

## 6. Fill in metadata and generate the sitemap at build time

Here is the full version of `vite.config.ts`.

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

`includedRoutes` matters because `vite-ssg` can't guess what `:slug` holds, so we give it a list of concrete routes. `dirStyle: "nested"` produces `tentang/index.html`, which most static hosts serve cleanly. `onPageRendered` fills in the metadata and adds the canonical. `vite-ssg` manages `<head>` with Unhead, which sets `lang="en"` by default, so the language is switched back to `id` here. For a similar reason, the meta tags in `index.html` are given placeholder content. Tags with empty `content` are dropped at render time. All values are escaped so a quote in a title doesn't break the HTML. The canonical tag tells search engines the main address of a page.

Add `public/robots.txt`.

```text
User-agent: *
Allow: /

Sitemap: https://contoh.com/sitemap.xml
```

## 7. Take care of images

Metadata alone isn't enough if the page feels slow or shifts while loading.

```html
<img src="/foto.webp" alt="Tampilan dashboard" width="1200" height="675" loading="lazy" />
```

`width` and `height` make the browser reserve space before the image downloads. Use `loading="lazy"` only for images below the first screen, not for the main image at the top. Use WebP or AVIF for page content, and JPG or PNG for social preview images.

## 8. Check the build output

```bash
npm run build
npm run preview
```

Open `dist/artikel/mengenal-ssg/index.html`. The article title, the `h1` content, the description, and the canonical should already be in the file, without running any JavaScript. Then run Lighthouse on the build output, not the dev server, and submit the sitemap in Google Search Console.

## Common errors

**`window is not defined` during build.** A component accesses a browser API while being rendered in Node.js. Move it into `onMounted`, or check `isClient`.

**The article pages don't appear in `dist`.** The dynamic route hasn't been added to `includedRoutes`.

**A hydration mismatch warning.** The server HTML differs from the first render in the browser, for example because of `Math.random()` or `new Date()` in the template.

**Refreshing a page gives a 404.** Make sure the host serves `index.html` inside the folder. For addresses that really don't exist, provide a `404.html` page.

## Summary

Prerendering makes content available in the HTML, one data list keeps the pages, metadata, and sitemap in sync, and the right image attributes prevent layout shifts. Technical SEO only opens the way. What gets a page found is still its content.

## References

- [vite-ssg on GitHub](https://github.com/antfu-collective/vite-ssg)
- [Vue, Server-Side Rendering](https://vuejs.org/guide/scaling-up/ssr.html)
- [Google Search Central, JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)
- [Google Search Central, Sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview)
- [The Open Graph protocol](https://ogp.me/)
