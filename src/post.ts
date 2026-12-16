// Dipakai aplikasi (src/blog.ts) dan vite.config.ts, jadi tanpa import.meta.glob/marked
export function parsePost(slug: string, raw: string) {
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const data: Record<string, string> = {};
  for (const line of (fm?.[1] ?? "").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return {
    slug,
    title: data.title ?? slug,
    description: data.description ?? "",
    date: data.date ?? "",
    thumbnail: data.thumbnail ?? "",
    draft: data.draft === "true",
    body: raw.slice(fm?.[0].length ?? 0),
  };
}

export const postSeo = (post: { title: string; description: string }) => ({
  title: `${post.title} | Mujahidin`,
  description: post.description,
});
