import type { ViteSSGOptions } from "vite-ssg";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { origin, pages } from "./src/seo";
import { parsePost, postSeo } from "./src/post";

const load = (dir: string) =>
  readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => parsePost(file.slice(0, -3), readFileSync(`${dir}/${file}`, "utf8")))
    .filter((post) => !post.draft);
const posts = load("content/blog");
const postsEn = load("content/blog-en");
const enSlugs = new Set(postsEn.map((post) => post.slug));
const idSlugs = new Set(posts.map((post) => post.slug));
const allPages = {
  ...pages,
  ...Object.fromEntries(posts.map((post) => [`/blog/${post.slug}`, postSeo(post)])),
  ...Object.fromEntries(postsEn.map((post) => [`/en/blog/${post.slug}`, postSeo(post)])),
};

// hreflang untuk pasangan ID/EN: /blog[/slug] <-> /en/blog[/slug]
function alternates(route: string) {
  const m = route.match(/^(?:\/en)?\/blog(?:\/([^/]+))?\/?$/);
  if (!m) return "";
  const slug = m[1];
  if (slug && !(enSlugs.has(slug) && idSlugs.has(slug))) return "";
  const tail = slug ? `/${slug}` : "";
  return [
    ["id", `${origin}/blog${tail}`],
    ["en", `${origin}/en/blog${tail}`],
    ["x-default", `${origin}/blog${tail}`],
  ]
    .map(([l, href]) => `<link rel="alternate" hreflang="${l}" href="${href}" />`)
    .join("");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  ssgOptions: <ViteSSGOptions>{
    dirStyle: "nested",
    // Isi title/description/canonical per halaman ke HTML statis
    onPageRendered(route: string, html: string) {
      const page = allPages[route];
      if (!page) return html;
      const url = `${origin}${route}`;
      return html
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`)
        .replace(/(<meta\s+name="description"\s+content=")[^"]*"/, `$1${esc(page.description)}"`)
        .replace(/(<meta\s+property="og:url"\s+content=")[^"]*"/, `$1${url}"`)
        .replace("</head>", `<link rel="canonical" href="${url}" />${alternates(route)}</head>`);
    },
    // Tambah /blog dan tiap artikel ke sitemap statis dari public/
    onFinished() {
      const entry = (base: string) => ({ slug, date }: { slug: string; date: string }) =>
        `  <url>\n    <loc>${origin}${base}${slug && `/${slug}`}</loc>\n${date ? `    <lastmod>${date}</lastmod>\n` : ""}  </url>\n`;
      const index = { slug: "", date: "" };
      const urls = [
        ...[index, ...posts].map(entry("/blog")),
        ...[index, ...postsEn].map(entry("/en/blog")),
      ].join("");
      const file = "dist/sitemap.xml";
      writeFileSync(file, readFileSync(file, "utf8").replace("</urlset>", `${urls}</urlset>`));
    },
  },
});
