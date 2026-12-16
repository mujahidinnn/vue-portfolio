---
title: Mengendalikan GitHub Actions dari Discord Lewat Cloudflare Worker
description: Cara saya membuat slash command Discord yang memicu workflow GitHub Actions, tanpa server yang menyala 24 jam dan tanpa biaya.
date: 2026-12-01
thumbnail: /blog/discord-slash-command-github-actions.webp
---

Saya punya pipeline yang membuat video podcast pendek secara otomatis, yaitu naskah ditulis AI, suara dari text-to-speech, lalu dirender dengan ffmpeg. Awalnya semua jalan di laptop. Masalahnya, laptop harus selalu menyala dan saya harus membuka terminal setiap kali mau merevisi naskah.

Akhirnya pipeline saya pindahkan ke **GitHub Actions**, dengan **Discord** sebagai "remote control". Saya cukup mengetik `/buat` atau `/revisi catatan:"..."` di Discord, dan 5–15 menit kemudian videonya masuk ke channel yang sama.

## Arsitekturnya

```
Discord (slash command)
   │  POST + tanda tangan Ed25519
   ▼
Cloudflare Worker  ──►  GitHub API: workflow_dispatch
                              │
                              ▼
                     GitHub Actions (render video)
                              │
                              ▼
                     Discord webhook (kirim hasil)
```

Kenapa ada Worker di tengah? Discord mewajibkan *interaction endpoint* membalas dalam **3 detik**, sedangkan render video butuh belasan menit. Jadi Worker hanya bertugas memverifikasi permintaan, memicu workflow, lalu langsung membalas "sedang diproses". Pekerjaan beratnya dikerjakan Actions.

## 1. Verifikasi tanda tangan dari Discord

Discord menandatangani setiap request. Endpoint yang tidak memverifikasinya akan ditolak saat didaftarkan. Di Worker, ini cukup dengan Web Crypto bawaan, tanpa library.

```js
const sig = req.headers.get("x-signature-ed25519");
const ts = req.headers.get("x-signature-timestamp");
const body = await req.text();

const key = await crypto.subtle.importKey(
  "raw", hex(env.DISCORD_PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"],
);
const valid = sig && ts &&
  await crypto.subtle.verify("Ed25519", key, hex(sig), new TextEncoder().encode(ts + body));
if (!valid) return new Response("bad signature", { status: 401 });

const it = JSON.parse(body);
if (it.type === 1) return Response.json({ type: 1 }); // PING dari Discord
```

Yang diverifikasi adalah gabungan `timestamp + body` mentah. Karena itu body harus dibaca dengan `req.text()`, bukan langsung `req.json()`.

## 2. Memicu workflow

Opsi dari slash command diteruskan sebagai `inputs` ke `workflow_dispatch`.

```js
const opt = Object.fromEntries((it.data.options || []).map((o) => [o.name, o.value]));

await fetch(`https://api.github.com/repos/${env.GH_REPO}/actions/workflows/podcast.yml/dispatches`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${env.GH_TOKEN}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "my-worker",
  },
  body: JSON.stringify({ ref: "main", inputs: { cmd: it.data.name, catatan: opt.catatan ?? "" } }),
});

return Response.json({ type: 4, data: { content: "🚀 Diproses, hasilnya masuk ±5–15 menit lagi." } });
```

Dua hal yang sempat membuat saya tersandung.

- Header **`User-Agent` wajib** untuk GitHub API. Tanpa header itu, request ditolak.
- Token cukup *fine-grained* dengan izin **Actions. Read/write** di satu repo saja. Jangan pakai token klasik yang aksesnya ke semua repo.

## 3. Sisi GitHub Actions

Workflow-nya menerima input yang sama, menjalankan script, lalu meng-commit "state" (episode berjalan, riwayat topik) kembali ke repo. Dengan begitu run berikutnya tahu harus melanjutkan dari mana, tanpa database.

```yaml
on:
  workflow_dispatch:
    inputs:
      cmd: { type: choice, options: [buat, revisi, ulang, setuju] }
      catatan: { default: "" }

concurrency: podcast # satu proses sekaligus, perintah berikutnya antre

jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: main # pakai state terbaru, bukan commit saat dipicu
      - run: node scripts/auto-podcast.mjs --once="${{ inputs.cmd }}"
      - name: simpan state
        if: always()
        run: |
          git add state
          git diff --cached --quiet || { git commit -m "state: ${{ inputs.cmd }}" && git pull --rebase && git push; }
```

`concurrency` penting di sini. Tanpa itu, dua perintah yang masuk berdekatan bisa jalan bersamaan dan menghasilkan video ganda. `ref: main` juga penting supaya run yang sempat antre membaca state paling baru.

## 4. Jadwal, pakai Cron Cloudflare, bukan cron GitHub

GitHub Actions punya `on: schedule`, tapi di jam sibuk eksekusinya bisa **telat berjam-jam**. Untuk konten yang harus siap di jam tertentu, itu tidak bisa dipakai. Solusinya, Worker yang sama juga punya *Cron Trigger*, dan cron Cloudflare jalan tepat waktu.

```toml
# wrangler.toml — waktu dalam UTC
[triggers]
crons = ["30 23,3,9 * * *"] # 06:30, 10:30, 16:30 WIB
```

```js
export default {
  async scheduled(_event, env) {
    await fetch(/* workflow_dispatch yang sama, inputs: { cmd: "jadwal" } */);
  },
  async fetch(req, env) { /* slash command di atas */ },
};
```

## Hasilnya

- **Biaya Rp0.** Worker masih jauh di bawah kuota gratis, dan Actions gratis untuk repo publik (repo privat dapat jatah menit gratis per bulan).
- Laptop boleh mati.
- Revisi naskah cukup dari HP lewat Discord.
- Kalau gagal, script mengirim notifikasi ❌ beserta tahap yang gagal ke channel yang sama.

Pola **Discord → Worker → workflow_dispatch** ini bisa dipakai untuk hal lain juga, yaitu deploy manual, membuat laporan, atau menjalankan script apa pun yang terlalu lama untuk serverless biasa.

## Baca juga

- [workers.dev diblokir dan Node.js gagal fetch](/blog/workers-dev-diblokir-ipv6-node)
- [Lip-sync otomatis dengan Whisper dan ffmpeg](/blog/lip-sync-video-podcast-whisper-ffmpeg)
