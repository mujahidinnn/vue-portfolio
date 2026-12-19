---
title: Adding a Markdown Blog to a Vue Portfolio Without a CMS
description: This blog is built from Markdown files in the repo and rendered to static HTML with vite-ssg, complete with per-article meta tags and an automatic sitemap.
date: 2026-12-01
thumbnail: /blog/blog-markdown-vue-vite-ssg.webp
---

The page you are reading is a Markdown file in my portfolio repo. There is no CMS, database, or admin dashboard. Writing an article only takes creating an `.md` file and running `git push`, and Vercel deploys it right away.

This site uses **Vue 3 + Vite + vite-ssg**. Here is how I added the blog with as few changes as possible.

## Why no CMS?

For a single-author blog where the author is also a developer, a CMS only adds work. You have to log in, there is a database to back up, and one more service that can go down. Markdown in Git gives you versions, review through pull requests, and free backups.

The main requirement is that articles must be **static HTML**, not rendered in the browser, so Google can read the content right away.

## 1. Article format

One file per article in `content/blog/`. The file name also becomes the URL.

```md
---
title: Article Title
description: Summary for the article list and search results.
date: 2026-12-01
draft: true
---

Article content in **Markdown**.
```

The frontmatter can be read with a regex of a few lines. A library like `gray-matter` isn't needed for a format as simple as `key: value`.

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

## 2. Read all articles with `import.meta.glob`

Vite can import every file that matches a pattern. With `?raw`, the content comes in as a string, which is then turned into HTML with `marked`.

```ts
import { marked } from "marked";

const files = import.meta.glob("../content/blog/*.md", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;

export const posts = Object.entries(files)
  .map(([path, raw]) => parsePost(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .filter((post) => import.meta.env.DEV || !post.draft) // drafts only show in dev
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((post) => ({ ...post, html: marked.parse(post.body, { async: false }) }));
```

## 3. One route per article

Instead of a dynamic `/blog/:slug` route, I create **one static route per article**. vite-ssg automatically *prerenders* all static routes, so no `includedRoutes` configuration is needed.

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

The article component only looks up the post by `slug` and renders `v-html="post.html"`. The content comes from my own repo, not from user input, so `v-html` is safe here.

## 4. Per-article meta tags in static HTML

This site already fills in `<title>`, `description`, and `canonical` through vite-ssg's `onPageRendered` hook. For articles, I only need to add the data. `vite.config.ts` runs in Node, so the article files are read directly with `fs`.

```ts
const posts = readdirSync("content/blog")
  .filter((file) => file.endsWith(".md"))
  .map((file) => parsePost(file.slice(0, -3), readFileSync(`content/blog/${file}`, "utf8")))
  .filter((post) => !post.draft);
```

`parsePost` is deliberately kept in a separate file that doesn't depend on `import.meta.glob` or `marked`, so the app and the config can share it.

## 5. Automatic sitemap

The sitemap for the main pages already exists as a static file in `public/`. After the build finishes, the `onFinished` hook adds the blog URLs to it.

```ts
onFinished() {
  const urls = posts
    .map((p) => `  <url><loc>${origin}/blog/${p.slug}</loc><lastmod>${p.date}</lastmod></url>\n`)
    .join("");
  const file = "dist/sitemap.xml";
  writeFileSync(file, readFileSync(file, "utf8").replace("</urlset>", `${urls}</urlset>`));
},
```

## The result

- The total addition is two Vue pages, two small TypeScript files, and one dependency (`marked`).
- Every article becomes static HTML with its own title, description, and canonical.
- Articles with `draft: true` only appear in `yarn dev`.

What I deliberately haven't added yet is syntax highlighting, RSS, and tags or categories. All of them can come later once there are many articles.

## Read also

- [Running code exercises in the browser](/blog/latihan-kode-di-browser-ruang-materi)
- [A local-first app without a backend](/blog/aplikasi-local-first-tanpa-backend-dexie)
