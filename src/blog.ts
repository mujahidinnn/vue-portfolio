import { marked } from "marked";
import { parsePost } from "./post";

const files = import.meta.glob("../content/blog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// <pre> di dalam blok kode sudah di-escape marked, jadi yang cocok selalu tag asli
const withCopyButton = (html: string) =>
  html
    .replace(/<pre>/g, '<div class="code-block"><button type="button" class="copy">Salin</button><pre>')
    .replace(/<\/pre>/g, "</pre></div>");

// ponytail: semua artikel ikut bundle utama; pindah ke glob lazy kalau artikel sudah puluhan
export const posts = Object.entries(files)
  .map(([path, raw]) => parsePost(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .filter((post) => import.meta.env.DEV || !post.draft)
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((post) => ({ ...post, html: withCopyButton(marked.parse(post.body, { async: false })) }));

export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("id-ID", { dateStyle: "long" });
