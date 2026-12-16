---
title: "Optimasi SEO untuk Situs Vue: Dari SPA ke Halaman Statis"
description: Prerender dengan vite-ssg, title dan canonical per halaman, sitemap, data pratinjau sosial, dan gambar yang tidak menggeser layout.
date: 2026-12-16
thumbnail: /blog/optimasi-seo-vite-ssg.webp
draft: true
---

SPA biasa mengirim HTML yang hampir kosong. Mesin pencari bisa menjalankan JavaScript, tetapi banyak layanan pratinjau tautan tidak. Portofolio ini memakai `vite-ssg`, sehingga tiap rute menjadi file HTML saat build.

## 1. Title dan description per halaman

Simpan di satu tempat:

```ts
export const pages = {
  "/": { title: "Nama | Frontend Developer", description: "..." },
  "/blog": { title: "Blog | Nama", description: "..." },
};
```

Lalu tulis ke HTML statis lewat `onPageRendered` di `vite.config.ts`:

```ts
ssgOptions: {
  dirStyle: "nested",
  onPageRendered(route, html) {
    const page = pages[route];
    if (!page) return html;
    return html
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${page.title}</title>`)
      .replace("</head>", `<link rel="canonical" href="${origin}${route}" /></head>`);
  },
},
```

Jika title berasal dari input pengguna atau CMS, escape dulu sebelum disisipkan.

## 2. Sitemap dan robots.txt

```text
User-agent: *
Allow: /

Sitemap: https://contoh.com/sitemap.xml
```

Buat daftar URL artikel dari file yang sama dengan sumber halamannya, supaya sitemap tidak tertinggal. Jangan masukkan draf.

## 3. Pratinjau saat dibagikan

```html
<meta property="og:title" content="Judul halaman" />
<meta property="og:description" content="Ringkasan singkat" />
<meta property="og:image" content="https://contoh.com/og.jpg" />
<meta property="og:url" content="https://contoh.com/halaman" />
```

Pakai URL absolut dan gambar JPG atau PNG berukuran sekitar 1200×630.

## 4. Gambar dan struktur

- Beri `width` dan `height` pada gambar agar layout tidak bergeser.
- Pakai `loading="lazy"` hanya untuk gambar di bawah layar pertama.
- Gunakan format WebP atau AVIF.
- Satu `h1` per halaman, dan tautan berupa `<a href>`, bukan `div` yang bisa diklik.

## 5. Ukur

Jalankan Lighthouse pada hasil build, bukan dev server. Daftarkan sitemap di Google Search Console, lalu pantau halaman mana yang terindeks.
