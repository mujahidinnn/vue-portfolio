---
title: "Tutorial Deploy Aplikasi React dengan Docker dan Nginx"
description: Build multi-stage, konfigurasi Nginx untuk SPA, dan cache file statis.
date: 2026-12-16
thumbnail: /blog/deploy-react-docker-nginx.webp
draft: true
---

## 1. Dockerfile dua tahap

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
```

Image akhir hanya berisi Nginx dan hasil build, tanpa `node_modules` dan kode sumber.

## 2. nginx.conf

```nginx
server {
    listen 80;
    root /usr/share/nginx/html;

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

`try_files ... /index.html` membuat alamat seperti `/laporan` tetap terbuka saat di-refresh. File di `/assets/` aman di-cache lama karena namanya berubah setiap build.

## 3. .dockerignore

```text
node_modules
dist
.git
.env*
```

## 4. Jalankan

```bash
docker build --build-arg VITE_API_URL=https://api.contoh.com -t web .
docker run -d -p 8080:80 web
```

Nilai `VITE_` tertanam saat build, jadi tiap lingkungan butuh image sendiri. Jangan kirim rahasia lewat `ARG`.
