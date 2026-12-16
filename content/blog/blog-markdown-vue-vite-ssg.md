---
title: Menambah Blog Markdown ke Portofolio Vue Tanpa CMS
description: Blog ini dibuat dari file Markdown di repo, dirender jadi HTML statis dengan vite-ssg, lengkap dengan meta tag per artikel dan sitemap otomatis.
date: 2026-12-01
thumbnail: /blog/blog-markdown-vue-vite-ssg.webp
---

Halaman yang sedang kamu baca adalah file Markdown di repo portofolio saya. Tidak ada CMS, database, atau dashboard admin. Menulis artikel cukup dengan membuat file `.md`, lalu `git push`, dan Vercel langsung men-deploy.

Situs ini memakai **Vue 3 + Vite + vite-ssg**. Berikut cara saya menambahkan blog dengan perubahan sesedikit mungkin.

## Kenapa tidak pakai CMS?

Untuk blog satu penulis yang juga developer, CMS justru menambah pekerjaan, yaitu harus login, ada database yang perlu di-backup, dan ada satu layanan lagi yang bisa down. Markdown di Git memberi versi, review lewat pull request, dan backup gratis.

Syarat utamanya, yaitu artikel harus berupa **HTML statis**, bukan dirender di browser, supaya Google bisa langsung membaca isinya.

## 1. Format artikel

Satu file per artikel di `content/blog/`. Nama file sekaligus jadi URL.

```md
---
title: Judul Artikel
description: Ringkasan untuk daftar artikel dan hasil pencarian.
date: 2026-12-01
draft: true
---

Isi artikel dalam **Markdown**.
```

Frontmatter-nya cukup dibaca dengan regex beberapa baris. Library seperti `gray-matter` tidak perlu untuk format `kunci: nilai` sesederhana ini.

```ts
export function parsePost(slug: string, raw: string) {
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const data: Record<string, string> = {};
  for (const line of (fm?.[1] ?? "").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { slug, ...data, draft: data.draft === "true", body: raw.slice(fm?.[0].length ?? 0) };
}
```

## 2. Membaca semua artikel dengan `import.meta.glob`

Vite bisa mengimpor semua file yang cocok dengan sebuah pola. Dengan `?raw`, isinya masuk sebagai string, lalu diubah jadi HTML dengan `marked`.

```ts
import { marked } from "marked";

const files = import.meta.glob("../content/blog/*.md", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;

export const posts = Object.entries(files)
  .map(([path, raw]) => parsePost(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .filter((post) => import.meta.env.DEV || !post.draft) // draft hanya tampil saat dev
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((post) => ({ ...post, html: marked.parse(post.body, { async: false }) }));
```

## 3. Satu rute per artikel

Daripada rute dinamis `/blog/:slug`, saya membuat **satu rute statis per artikel**. vite-ssg otomatis me-*prerender* semua rute statis, jadi tidak perlu konfigurasi `includedRoutes`.

```ts
export const routes = [
  { path: "/blog", component: Blog },
  ...posts.map((post) => ({
    path: `/blog/${post.slug}`,
    component: BlogPost,
    props: { slug: post.slug },
    meta: { title: `${post.title} | Mujahidin`, description: post.description },
  })),
];
```

Komponen artikelnya hanya mencari post berdasarkan `slug` lalu menampilkan `v-html="post.html"`. Isinya berasal dari repo sendiri, bukan input pengguna, jadi `v-html` aman di sini.

## 4. Meta tag per artikel di HTML statis

Situs ini sudah mengisi `<title>`, `description`, dan `canonical` lewat hook `onPageRendered` milik vite-ssg. Untuk artikel, saya hanya perlu menambahkan datanya. `vite.config.ts` berjalan di Node, jadi file artikel dibaca langsung dengan `fs`.

```ts
const posts = readdirSync("content/blog")
  .filter((file) => file.endsWith(".md"))
  .map((file) => parsePost(file.slice(0, -3), readFileSync(`content/blog/${file}`, "utf8")))
  .filter((post) => !post.draft);
```

`parsePost` sengaja ditaruh di file terpisah yang tidak bergantung pada `import.meta.glob` atau `marked`, supaya bisa dipakai bersama oleh aplikasi dan config.

## 5. Sitemap otomatis

Sitemap halaman utama sudah ada sebagai file statis di `public/`. Setelah build selesai, hook `onFinished` menambahkan URL blog ke dalamnya.

```ts
onFinished() {
  const urls = posts
    .map((p) => `  <url><loc>${origin}/blog/${p.slug}</loc><lastmod>${p.date}</lastmod></url>\n`)
    .join("");
  const file = "dist/sitemap.xml";
  writeFileSync(file, readFileSync(file, "utf8").replace("</urlset>", `${urls}</urlset>`));
},
```

## Hasilnya

- Total tambahan, yaitu dua halaman Vue, dua file TypeScript kecil, dan satu dependency (`marked`).
- Setiap artikel jadi HTML statis dengan title, description, dan canonical sendiri.
- Artikel `draft: true` hanya muncul di `yarn dev`.

Yang sengaja belum saya tambahkan, yaitu syntax highlighting, RSS, dan tag atau kategori. Semuanya bisa menyusul kalau artikelnya sudah banyak.

## Baca juga

- [Menjalankan latihan kode di browser](/blog/latihan-kode-di-browser-ruang-materi)
- [Aplikasi local-first tanpa backend](/blog/aplikasi-local-first-tanpa-backend-dexie)
