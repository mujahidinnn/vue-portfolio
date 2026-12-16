---
title: "workers.dev Tidak Bisa Dibuka dan Node.js Gagal Fetch, Dua Masalah Jaringan Saat Deploy"
description: Pengalaman memindahkan dashboard dari Cloudflare Workers ke Vercel karena domain workers.dev diblokir DNS, dan memperbaiki Node.js yang gagal koneksi karena IPv6.
date: 2026-12-01
thumbnail: /blog/workers-dev-diblokir-ipv6-node.webp
---

Saya membuat dashboard kecil untuk memantau semua proyek otomasi konten saya, yaitu status GitHub Actions, plus link ke Discord, YouTube, dan layanan lain dalam satu halaman. Awalnya dashboard itu saya deploy ke Cloudflare Workers. Di situ saya bertemu dua masalah jaringan yang ternyata tidak ada hubungannya dengan kode.

## Masalah 1, `*.workers.dev` diblokir DNS

Deploy-nya sukses. Tapi waktu URL `nama-proyek.akun.workers.dev` dibuka dari internet rumah, yang muncul justru **halaman blokir** dari provider.

Penyebabnya. Banyak DNS provider di Indonesia memblokir domain `workers.dev` secara keseluruhan, karena subdomain gratis itu sering disalahgunakan. Aplikasinya sendiri tidak salah apa-apa.

Cara memastikannya.

```bash
# DNS bawaan provider
nslookup nama-proyek.akun.workers.dev

# Bandingkan dengan DNS publik
nslookup nama-proyek.akun.workers.dev 1.1.1.1
```

Kalau hasil keduanya berbeda (DNS provider mengarah ke IP halaman blokir), berarti masalahnya di DNS.

**Solusinya. Jangan bergantung pada subdomain gratis bersama.** Ada dua pilihan.

1. Pasang **custom domain** ke Worker, misalnya `dash.domainmu.com`.
2. Pindah hosting. Saya memilih ini. Dashboard dipindah ke **Vercel** dengan subdomain dari domain sendiri, karena portofolio saya sudah di Vercel dan pengaturannya jadi satu tempat.

Pelajarannya, yaitu untuk apa pun yang akan dibuka orang lain (klien, rekan kerja, atau diri sendiri dari jaringan berbeda), **pakai domain sendiri**. Subdomain gratis bersama seperti `workers.dev`, `vercel.app`, atau `netlify.app` bisa ikut terblokir gara-gara ulah pengguna lain.

## Masalah 2, Node.js gagal fetch, padahal browser lancar

Masalah kedua muncul di laptop. `wrangler` dan script Node lainnya sering gagal dengan error seperti berikut.

```
Error: connect ETIMEDOUT
TypeError: fetch failed
```

Padahal website yang sama terbuka normal di browser.

Penyebabnya, jaringan saya **mendapat alamat IPv6, tapi rute IPv6-nya rusak**. Browser modern memakai *Happy Eyeballs*, yaitu mencoba IPv6 dan IPv4 hampir bersamaan, lalu memakai yang lebih dulu berhasil, sehingga masalahnya tidak terasa. Node.js, tergantung versinya, bisa mencoba alamat IPv6 lebih dulu dan menunggu sampai timeout.

Cara mengeceknya.

```bash
curl -6 -m 5 https://api.github.com   # gagal / timeout
curl -4 -m 5 https://api.github.com   # berhasil
```

**Perbaikannya. Minta Node mendahulukan IPv4.** Tidak perlu mengubah kode, cukup lewat environment variable.

```bash
export NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"
```

- `--dns-result-order=ipv4first`. Hasil DNS diurutkan dengan alamat IPv4 di depan.
- `--no-network-family-autoselection`. Mematikan pemilihan otomatis antara IPv4 dan IPv6 di Node versi baru, supaya urutan di atas benar-benar dipakai.

Taruh baris itu di `~/.bashrc` atau `~/.zshrc` supaya berlaku untuk semua tool berbasis Node. `wrangler`, `vercel`, `npm`, dan script sendiri.

Catatan. Ini perbaikan **di sisi klien**, khusus untuk jaringan yang IPv6-nya bermasalah. Kalau pindah ke jaringan dengan IPv6 normal, opsi ini aman dibiarkan karena IPv4 tetap jalan.

## Ringkasan

| Gejala | Penyebab | Solusi |
|---|---|---|
| `*.workers.dev` menampilkan halaman blokir | DNS provider memblokir domain bersama | Custom domain, atau pindah hosting dengan domain sendiri |
| Node `fetch failed` / `ETIMEDOUT`, browser normal | Rute IPv6 rusak, Node mencoba IPv6 dulu | `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"` |

Dua-duanya bukan bug di kode. Ini mengingatkan saya. Kalau sesuatu "jalan di sini tapi tidak di sana", cek dulu jaringannya sebelum membongkar aplikasi.

## Baca juga

- [Lip-sync otomatis dengan Whisper dan ffmpeg](/blog/lip-sync-video-podcast-whisper-ffmpeg)
- [Mengendalikan GitHub Actions dari Discord](/blog/discord-slash-command-github-actions)
