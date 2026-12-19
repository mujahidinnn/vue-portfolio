---
title: "Tutorial on Deploying a React App with Docker and Nginx"
description: Multi-stage build, Nginx configuration for SPAs, and caching static files.
date: 2026-12-16
thumbnail: /blog/deploy-react-docker-nginx.webp
---
In this tutorial you will wrap a React (Vite) app into a single Docker image served by Nginx. The result can be run with the same command on a laptop or on a server, with no need to install Node.js on that server.

Why not just run `npm run dev` on the server? The dev server is made for developing apps, not for serving users. The output of `npm run build` is just static HTML, CSS, and JavaScript files, and Nginx is a very good fit for serving files like that. By the end of the tutorial, you will have a two-stage Dockerfile, correct SPA routing, caching rules, and a Compose file.

## Prerequisites

- Node.js 24 LTS and npm (only for creating and trying the project on your own computer).
- Docker Engine or Docker Desktop, with the Compose plugin.
- Comfortable running commands in a terminal.

Make sure both are available.

```bash
node -v
docker -v
docker compose version
```

## 1. Set up the React project

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install
npm run build
```

The commands above create a React project with TypeScript, install its dependencies, then try a production build. When it finishes, a `dist/` folder appears, and the contents of this folder are what Nginx will serve. If the build already fails on your computer, fix that first before continuing, because inside Docker the result will be the same.

If you already have your own project, skip the first command. Make sure `package-lock.json` exists and is committed.

## 2. Add .dockerignore

Create a `.dockerignore` file at the project root.

```text
node_modules
dist
.git
.env*
Dockerfile
compose.yaml
```

This file decides what is not sent to Docker during the build. The `node_modules` from your computer may contain binaries for a different operating system, so they have to be installed again inside the container. The `.env` files are excluded so their contents are not copied into an image layer. As an extra benefit, the build is faster because fewer files are sent.

## 3. Write the Nginx configuration

Create the file `nginx.conf`.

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

There are three important things here.

First, `try_files $uri $uri/ /index.html`. In an SPA, an address like `/laporan` has no physical file on the server. The routing is handled by JavaScript. This line tells Nginx to send `index.html` if the requested file does not exist, so the page still opens when refreshed.

Second, caching. Vite puts the build output in `assets/` with a hash in the file name, for example `index-a1b2c3.js`. If the content changes, the name changes too, so it is safe for the browser to keep it for a year. In contrast, `index.html` gets `no-cache`, which means the browser may store it but must validate with the server before using it. That way users get the new version right after a deploy.

Third, `try_files $uri =404` in `/assets/` prevents a JavaScript file that no longer exists from being answered with `index.html`. Without that line, the browser receives HTML when it asks for JavaScript and shows a confusing error. `gzip` compresses text files so they download faster.

## 4. Create a two-stage Dockerfile

Create a file named `Dockerfile`.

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

The `build` stage uses a Node image to install dependencies and build the app. The second stage starts from a clean Nginx image, then only copies the configuration and the `dist` folder. The final image contains no Node.js, `node_modules`, or source code, so its size is small and there is less to attack.

The order of `COPY` is deliberate too. Docker caches per instruction. Because `package*.json` is copied first, `npm ci` is not repeated as long as the list of dependencies does not change, even if you change the code. `npm ci` installs the exact versions in the lockfile and fails if the lockfile does not match `package.json`.

## 5. Build and run

```bash
docker build -t web:1.0 .
docker run -d --name web -p 8080:80 web:1.0
docker images web
```

The `-t` option gives the image a name and tag. The `-d` option runs the container in the background, while `-p 8080:80` forwards port 8080 on your computer to port 80 in the container. Open `http://localhost:8080`, then check the headers from the terminal.

```bash
curl -I http://localhost:8080/
curl -I http://localhost:8080/halaman-apa-saja
```

Both should return status `200` with `Cache-Control: no-cache`. To see the logs and clean up the container.

```bash
docker logs web
docker rm -f web
```

## 6. Pass configuration at build time

Say your app reads the API address like this.

```ts
const baseUrl = import.meta.env.VITE_API_URL;
```

Pass the value through `--build-arg`.

```bash
docker build --build-arg VITE_API_URL=https://api.example.com -t web:1.0 .
```

Vite replaces `import.meta.env.VITE_API_URL` with the text of its value during the build. That means the value is baked into the JavaScript files. Changing the environment variable at `docker run` has no effect, and every environment (staging, production) needs its own image. Because anyone can read the JavaScript files in the browser, never put passwords, tokens, or secret keys in variables that start with `VITE_`.

## Final version with Compose

So you do not have to remember long options, create `compose.yaml`.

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

Run it.

```bash
docker compose up -d --build
docker compose ps
```

`build.args` fills the `ARG` in the Dockerfile, `restart: unless-stopped` starts the container again after the server reboots, and `healthcheck` marks the container as `unhealthy` if Nginx stops responding. Your final project structure.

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

To update the app on the server, pull the latest code and run `docker compose up -d --build` again. In production, put a reverse proxy or load balancer in front of the container to handle HTTPS.

## Common errors

**404 page on refresh.** The Nginx configuration was not copied or the `try_files` to `index.html` is missing. Check with `docker exec web cat /etc/nginx/conf.d/default.conf`.

**`npm ci` fails because the lockfile is out of sync.** Run `npm install` on your computer, then commit the new `package-lock.json`.

**A `VITE_` variable is `undefined`.** Make sure the `ARG` is declared before `RUN npm run build`, is in the `build` stage, and its name is exactly the same as the one passed in.

**`port is already allocated`.** Port 8080 is in use. Change it to `-p 8081:80`, or stop the old container.

**The default Nginx page shows up.** Your project's build output folder may not be `dist`. Adjust the path in `COPY --from=build`.

## Summary

You have built a lean two-stage image, set up SPA routing, given hashed files a long cache and `index.html` validation, and run it with Compose. Remember one main rule. `VITE_` configuration is decided at build time, and its value is public.

## References

- [Docker, Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [Docker Compose file reference](https://docs.docker.com/reference/compose-file/)
- [Nginx, try_files](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files)
- [Vite, Env Variables and Modes](https://vite.dev/guide/env-and-mode)
- [Vite, Building for Production](https://vite.dev/guide/build)
