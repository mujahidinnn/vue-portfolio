import { marked } from "marked";
import { parsePost } from "./post";

const files = import.meta.glob("../content/blog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// <pre> di dalam blok kode sudah di-escape marked, jadi yang cocok selalu tag asli
const icon = (name: string, d: string) =>
  `<svg class="${name}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const copyButton = `<button type="button" class="copy" aria-label="Salin kode" title="Salin">${
  icon("idle", "M9 9h11v11H9zM5 15H4V4h11v1") + icon("done", "M20 6 9 17l-5-5")
}</button>`;

const withCopyButton = (html: string) =>
  html
    .replace(/<pre>/g, `<div class="code-block">${copyButton}<pre>`)
    .replace(/<\/pre>/g, "</pre></div>");

// ponytail: semua artikel ikut bundle utama; pindah ke glob lazy kalau artikel sudah puluhan
export const posts = Object.entries(files)
  .map(([path, raw]) => parsePost(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .filter((post) => import.meta.env.DEV || !post.draft)
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((post) => ({ ...post, html: withCopyButton(marked.parse(post.body, { async: false })) }));

export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("id-ID", { dateStyle: "long" });
