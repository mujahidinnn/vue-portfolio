// Jalankan: node scripts/blog-covers/convert.mjs <folder-png>. sharp dipinjam dari lms-ruang-materi.
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
const sharp = createRequire(`${process.env.HOME}/Desktop/project/porto/lms-ruang-materi/package.json`)("sharp");
const src = process.argv[2];
for (const f of readdirSync(src).filter((f) => f.endsWith(".png")))
  await sharp(`${src}/${f}`).resize(1200, 630).webp({ quality: 80 }).toFile(`public/blog/${f.replace(".png", ".webp")}`);
const sheet = readdirSync(src).filter((f) => f.endsWith(".png")).sort();
await sharp({ create: { width: 1600, height: Math.ceil(sheet.length / 4) * 210, channels: 3, background: "#000" } })
  .composite(await Promise.all(sheet.map(async (f, i) => ({ input: await sharp(`${src}/${f}`).resize(398, 208, { fit: "cover" }).toBuffer(), left: (i % 4) * 400, top: Math.floor(i / 4) * 210 }))))
  .jpeg().toFile(`${src}/sheet.jpg`);
