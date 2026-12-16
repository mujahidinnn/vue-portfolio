---
title: "Tutorial Deploy Aplikasi React dengan Docker dan Nginx"
description: Build multi-stage, konfigurasi Nginx untuk SPA, dan cache file statis.
date: 2026-12-16
thumbnail: /blog/deploy-react-docker-nginx.webp
---
Di tutorial ini kamu akan membungkus aplikasi React (Vite) menjadi satu image Docker yang disajikan oleh Nginx. Hasilnya bisa dijalankan dengan perintah yang sama di laptop maupun di server, tanpa perlu memasang Node.js di server tersebut.

Kenapa tidak menjalankan `npm run dev` saja di server? Dev server dibuat untuk mengembangkan aplikasi, bukan melayani pengguna. Hasil `npm run build` hanyalah file HTML, CSS, dan JavaScript statis, dan Nginx sangat cocok untuk menyajikan file seperti itu. Di akhir tutorial, kamu punya Dockerfile dua tahap, routing SPA yang benar, aturan cache, dan file Compose.

## Prasyarat

- Node.js 24 LTS dan npm (hanya untuk membuat dan mencoba proyek di komputer sendiri).
- Docker Engine atau Docker Desktop, lengkap dengan plugin Compose.
- Terbiasa menjalankan perintah di terminal.

Pastikan keduanya tersedia:

```bash
node -v
docker -v
docker compose version
```

## Langkah 1: Siapkan proyek React

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install
npm run build
```

Perintah di atas membuat proyek React dengan TypeScript, memasang dependensinya, lalu mencoba build produksi. Setelah selesai akan muncul folder `dist/`, dan isi folder inilah yang nantinya disajikan Nginx. Jika build sudah gagal di komputermu, perbaiki dulu sebelum lanjut, karena di dalam Docker hasilnya akan sama.

Kalau kamu sudah punya proyek sendiri, lewati perintah pertama. Pastikan `package-lock.json` ada dan ikut di-commit.

## Langkah 2: Tambahkan .dockerignore

Buat file `.dockerignore` di akar proyek:

```text
node_modules
dist
.git
.env*
Dockerfile
compose.yaml
```

File ini menentukan apa saja yang tidak dikirim ke Docker saat build. `node_modules` dari komputermu bisa berisi binary untuk sistem operasi yang berbeda, sehingga harus dipasang ulang di dalam container. File `.env` dikecualikan agar isinya tidak ikut tersalin ke lapisan image. Manfaat tambahannya, proses build lebih cepat karena file yang dikirim lebih sedikit.

## Langkah 3: Tulis konfigurasi Nginx

Buat file `nginx.conf`:

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;

    location /assets/ {
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache";
    }
}
```

Ada tiga hal penting di sini.

Pertama, `try_files $uri $uri/ /index.html`. Pada aplikasi SPA, alamat seperti `/laporan` tidak punya file fisik di server. Routing-nya diurus oleh JavaScript. Baris ini menyuruh Nginx mengirim `index.html` jika file yang diminta tidak ada, sehingga halaman tetap terbuka saat di-refresh.

Kedua, cache. Vite menaruh hasil build di `assets/` dengan hash pada nama file, misalnya `index-a1b2c3.js`. Jika isinya berubah, namanya ikut berubah, jadi aman disimpan browser selama setahun. Sebaliknya, `index.html` diberi `no-cache`, artinya browser boleh menyimpannya tetapi harus memvalidasi ke server sebelum memakainya. Dengan begitu pengguna langsung mendapat versi baru setelah deploy.

Ketiga, `try_files $uri =404` di `/assets/` mencegah file JavaScript yang sudah tidak ada dibalas dengan `index.html`. Tanpa baris itu, browser menerima HTML saat meminta JavaScript dan memunculkan error yang membingungkan. `gzip` mengompres file teks agar lebih cepat diunduh.

## Langkah 4: Buat Dockerfile dua tahap

Buat file bernama `Dockerfile`:

```dockerfile
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL
RUN npm run build

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
```

Tahap `build` memakai image Node untuk memasang dependensi dan membangun aplikasi. Tahap kedua dimulai dari image Nginx yang bersih, lalu hanya menyalin konfigurasi dan folder `dist`. Image akhir tidak berisi Node.js, `node_modules`, ataupun kode sumber, sehingga ukurannya kecil dan hal yang bisa diserang lebih sedikit.

Urutan `COPY` juga disengaja. Docker menyimpan cache per instruksi. Karena `package*.json` disalin lebih dulu, `npm ci` tidak diulang selama daftar dependensi tidak berubah, walaupun kamu mengubah kode. `npm ci` memasang versi persis seperti di lockfile dan gagal jika lockfile tidak cocok dengan `package.json`.

## Langkah 5: Build dan jalankan

```bash
docker build -t web:1.0 .
docker run -d --name web -p 8080:80 web:1.0
docker images web
```

Opsi `-t` memberi nama dan tag pada image. Opsi `-d` menjalankan container di latar belakang, sedangkan `-p 8080:80` meneruskan port 8080 di komputermu ke port 80 di container. Buka `http://localhost:8080`, lalu periksa header dari terminal:

```bash
curl -I http://localhost:8080/
curl -I http://localhost:8080/halaman-apa-saja
```

Keduanya seharusnya berstatus `200` dengan `Cache-Control: no-cache`. Untuk melihat log dan membersihkan container:

```bash
docker logs web
docker rm -f web
```

## Langkah 6: Kirim konfigurasi saat build

Misalkan aplikasimu membaca alamat API seperti ini:

```ts
const baseUrl = import.meta.env.VITE_API_URL;
```

Kirim nilainya lewat `--build-arg`:

```bash
docker build --build-arg VITE_API_URL=https://api.example.com -t web:1.0 .
```

Vite mengganti `import.meta.env.VITE_API_URL` dengan teks nilainya saat build. Artinya nilai itu tertanam di dalam file JavaScript. Mengubah environment variable saat `docker run` tidak berpengaruh, dan setiap lingkungan (staging, produksi) butuh image sendiri. Karena siapa pun bisa membaca file JavaScript di browser, jangan pernah menaruh kata sandi, token, atau kunci rahasia di variabel berawalan `VITE_`.

## Versi final dengan Compose

Agar tidak perlu mengingat opsi yang panjang, buat `compose.yaml`:

```yaml
services:
  web:
    build:
      context: .
      args:
        VITE_API_URL: ${VITE_API_URL:-https://api.example.com}
    image: web:1.0
    ports:
      - "8080:80"
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://127.0.0.1/"]
      interval: 30s
      timeout: 3s
      retries: 3
```

Jalankan:

```bash
docker compose up -d --build
docker compose ps
```

`build.args` mengisi `ARG` di Dockerfile, `restart: unless-stopped` menyalakan lagi container setelah server reboot, dan `healthcheck` menandai container sebagai `unhealthy` jika Nginx berhenti merespons. Struktur akhir proyekmu:

```text
web/
  src/
  .dockerignore
  Dockerfile
  compose.yaml
  nginx.conf
  package.json
  package-lock.json
```

Untuk memperbarui aplikasi di server, tarik kode terbaru lalu jalankan lagi `docker compose up -d --build`. Di produksi, taruh reverse proxy atau load balancer di depan container untuk menangani HTTPS.

## Error yang sering muncul

**Halaman 404 saat di-refresh.** Konfigurasi Nginx tidak tersalin atau `try_files` ke `index.html` tidak ada. Periksa dengan `docker exec web cat /etc/nginx/conf.d/default.conf`.

**`npm ci` gagal karena lockfile tidak sinkron.** Jalankan `npm install` di komputermu, lalu commit `package-lock.json` yang baru.

**Variabel `VITE_` bernilai `undefined`.** Pastikan `ARG` dideklarasikan sebelum `RUN npm run build`, berada di tahap `build`, dan namanya sama persis dengan yang dikirim.

**`port is already allocated`.** Port 8080 sedang dipakai. Ganti menjadi `-p 8081:80`, atau hentikan container lama.

**Halaman bawaan Nginx yang muncul.** Folder hasil build proyekmu mungkin bukan `dist`. Sesuaikan path pada `COPY --from=build`.

## Ringkasan

Kamu sudah membuat image dua tahap yang ramping, mengatur routing SPA, memberi cache panjang pada file ber-hash dan validasi pada `index.html`, serta menjalankannya dengan Compose. Ingat satu aturan utamanya: konfigurasi `VITE_` ditentukan saat build, dan nilainya bersifat publik.

## Referensi

- [Docker: Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [Docker Compose file reference](https://docs.docker.com/reference/compose-file/)
- [Nginx: try_files](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files)
- [Vite: Env Variables and Modes](https://vite.dev/guide/env-and-mode)
- [Vite: Building for Production](https://vite.dev/guide/build)
