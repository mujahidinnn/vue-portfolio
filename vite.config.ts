import type { ViteSSGOptions } from "vite-ssg";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { origin, pages } from "./src/seo";
import { parsePost, postSeo } from "./src/post";

const posts = readdirSync("content/blog")
  .filter((file) => file.endsWith(".md"))
  .map((file) => parsePost(file.slice(0, -3), readFileSync(`content/blog/${file}`, "utf8")))
  .filter((post) => !post.draft);
const allPages = {
  ...pages,
  ...Object.fromEntries(posts.map((post) => [`/blog/${post.slug}`, postSeo(post)])),
};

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
        .replace("</head>", `<link rel="canonical" href="${url}" /></head>`);
    },
    // Tambah /blog dan tiap artikel ke sitemap statis dari public/
    onFinished() {
      const urls = [{ slug: "", date: "" }, ...posts]
        .map(({ slug, date }) =>
          `  <url>\n    <loc>${origin}/blog${slug && `/${slug}`}</loc>\n${date ? `    <lastmod>${date}</lastmod>\n` : ""}  </url>\n`)
        .join("");
      const file = "dist/sitemap.xml";
      writeFileSync(file, readFileSync(file, "utf8").replace("</urlset>", `${urls}</urlset>`));
    },
  },
});
