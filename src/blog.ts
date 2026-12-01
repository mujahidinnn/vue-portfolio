import { marked } from "marked";
import { parsePost } from "./post";

const files = import.meta.glob("../content/blog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// ponytail: semua artikel ikut bundle utama; pindah ke glob lazy kalau artikel sudah puluhan
export const posts = Object.entries(files)
  .map(([path, raw]) => parsePost(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .filter((post) => import.meta.env.DEV || !post.draft)
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((post) => ({ ...post, html: marked.parse(post.body, { async: false }) }));

export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("id-ID", { dateStyle: "long" });
