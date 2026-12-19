import { marked } from "marked";
import { parsePost } from "./post";

const id = import.meta.glob("../content/blog/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const en = import.meta.glob("../content/blog-en/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export type Lang = "id" | "en";
const ui = {
  id: { copy: "Salin kode", locale: "id-ID", base: "/blog" },
  en: { copy: "Copy code", locale: "en-US", base: "/en/blog" },
};
export const blogBase = (lang: Lang) => ui[lang].base;

// <pre> di dalam blok kode sudah di-escape marked, jadi yang cocok selalu tag asli
const icon = (name: string, d: string) =>
  `<svg class="${name}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const copyButton = (lang: Lang) => `<button type="button" class="copy" aria-label="${ui[lang].copy}" title="${ui[lang].copy}">${
  icon("idle", "M9 9h11v11H9zM5 15H4V4h11v1") + icon("done", "M20 6 9 17l-5-5")
}</button>`;

const withCopyButton = (html: string, lang: Lang) =>
  html
    .replace(/<pre>/g, `<div class="code-block">${copyButton(lang)}<pre>`)
    .replace(/<\/pre>/g, "</pre></div>");

// ponytail: semua artikel ikut bundle utama; pindah ke glob lazy kalau artikel sudah puluhan
const build = (files: Record<string, string>, lang: Lang) =>
  Object.entries(files)
    .map(([path, raw]) => parsePost(path.split("/").pop()!.replace(/\.md$/, ""), raw))
    .filter((post) => import.meta.env.DEV || !post.draft)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((post) => ({
      ...post,
      // Tautan antarartikel ditulis /blog/<slug>; di versi EN diarahkan ke /en/blog/<slug>
      html: withCopyButton(
        marked.parse(post.body, { async: false }),
        lang,
      ).replace(/href="\/blog\//g, lang === "en" ? 'href="/en/blog/' : 'href="/blog/'),
    }));

export const posts = build(id, "id");
export const postsEn = build(en, "en");
export const postsFor = (lang: Lang) => (lang === "en" ? postsEn : posts);

export const formatDate = (date: string, lang: Lang = "id") =>
  new Date(date).toLocaleDateString(ui[lang].locale, { dateStyle: "long" });
