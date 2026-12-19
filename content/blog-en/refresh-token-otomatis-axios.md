---
title: "Automatic Token Refresh with an Axios Interceptor"
description: Renew the access token when the API replies 401, then retry the request without bothering the user.
date: 2026-12-16
thumbnail: /blog/refresh-token-otomatis-axios.webp
---

In this tutorial you will build an HTTP client that renews the access token automatically. When the API replies `401`, the client asks for a new token, retries the failed request, and the user notices nothing. Only if the refresh token is no longer valid either is the user sent to the login page.

Access tokens are deliberately short-lived so the damage is small if one leaks. Without automatic handling, users can get thrown out in the middle of filling a long form. The refresh token, which lives longer, is used only to exchange for a new token.

## Prerequisites

- The latest LTS version of Node.js and npm.
- TypeScript basics, `async`/`await`, and Promises.
- Familiarity with sending requests with Axios.

## 1. Set up the project

```bash
npm create vite@latest token-demo -- --template vanilla-ts
cd token-demo
npm install
npm install axios axios-auth-refresh
```

We use `axios-auth-refresh` version 5 because it already handles the hardest part. Only one refresh runs even when many requests fail at the same time, and the other requests wait until the new token is available.

## 2. Build a mock API

So you can follow along without a real backend, create `server.js` in the project root. The access token here is deliberately valid for only 10 seconds.

```js
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const access = new Map(); // token -> expiry time
const refresh = new Set();

function buatToken() {
  const access_token = randomUUID();
  const refresh_token = randomUUID();
  access.set(access_token, Date.now() + 10_000);
  refresh.add(refresh_token);
  return { access_token, refresh_token };
}

createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const kirim = (status, data) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };

  if (req.url === "/auth/login") return kirim(200, buatToken());

  if (req.url === "/auth/refresh") {
    const { refresh_token } = JSON.parse(body || "{}");
    // single use: the old token is revoked right away
    if (!refresh.delete(refresh_token)) return kirim(401, { pesan: "Sesi habis" });
    return kirim(200, buatToken());
  }

  const token = req.headers.authorization?.replace("Bearer ", "");
  if ((access.get(token) ?? 0) < Date.now()) {
    return kirim(401, { pesan: "Token kedaluwarsa" });
  }
  kirim(200, { jalur: req.url, waktu: new Date().toISOString() });
}).listen(4000, () => console.log("API tiruan di http://localhost:4000"));
```

This server applies *rotation*. Every refresh produces a new refresh token and the old one is revoked. That behavior is common in auth servers, and it is the reason two refreshes must not run at the same time. The login here doesn't check a password because it is only for practice.

Point `/api` requests to that server through `vite.config.ts`, so you don't have to configure CORS.

```ts
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
```

## 3. Keep token access in one place

Create `src/auth.ts`.

```ts
type Tokens = { access_token: string; refresh_token: string };

export const getToken = () => localStorage.getItem("access_token");
export const getRefreshToken = () => localStorage.getItem("refresh_token");

export function setTokens(tokens: Tokens) {
  localStorage.setItem("access_token", tokens.access_token);
  localStorage.setItem("refresh_token", tokens.refresh_token);
}

export function clearTokens() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
}
```

The whole app reads and writes tokens through these functions. If the storage method changes later, only one file needs to be touched. `localStorage` can be read by any script on the page, so an XSS hole means the tokens get read too. If the backend supports it, store the refresh token in a cookie with `HttpOnly`, `Secure`, and `SameSite`.

## 4. Attach the token to every request

Create `src/api.ts`.

```ts
import axios from "axios";
import { getToken } from "./auth";

export const baseURL = "/api";
export const request = axios.create({ baseURL });

request.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

The token is read inside the interceptor, not once when the instance is created. That way a request retried after a refresh automatically carries the newest token.

## 5. Add automatic refresh

Update the import lines in `src/api.ts`, then add the following code below them.

```ts
import { createAuthRefresh } from "axios-auth-refresh";

createAuthRefresh(request, async () => {
  const { data } = await axios.post(`${baseURL}/auth/refresh`, {
    refresh_token: getRefreshToken(),
  });
  setTokens(data);
}, { deduplicateRefresh: false });
```

This function is called when a request made through `request` gets a `401`. Once its Promise resolves, the library retries the failed request. Note that the refresh uses plain `axios`, not `request`, so a `401` from the refresh endpoint doesn't enter the same interceptor. The final version below adds failure handling.

The `deduplicateRefresh: false` option needs an explanation because its name is misleading. With the default value (`true`), the library holds *new* requests while a refresh is running, but a request that was already sent and only receives its `401` at that moment is rejected right away without being retried. With `false`, that request also waits for the same refresh Promise and is then retried, so the refresh endpoint still isn't called multiple times for one batch of requests. Because the built-in safeguard is turned off, the refresh must use plain `axios` as above.

## 6. Redirect to the login page safely

If the refresh fails, save the current address so the user can come back after logging in. An address from a query string can be manipulated, so accept internal addresses only.

```ts
export function tujuanAman(nilai: string | null) {
  if (!nilai) return "/";
  const url = new URL(nilai, window.location.origin);
  const internal =
    url.origin === window.location.origin && !url.pathname.startsWith("//");
  return internal ? url.pathname + url.search : "/";
}
```

Without this check, a link like `/masuk?tujuan=https://situs-jahat.example` would send the victim to another site after they log in successfully. This hole is known as an *open redirect*.

## Final code

`src/api.ts`.

```ts
import axios from "axios";
import {
  createAuthRefresh,
  type AxiosAuthRefreshRequestConfig,
} from "axios-auth-refresh";
import { clearTokens, getRefreshToken, getToken, setTokens } from "./auth";

export const baseURL = "/api";
export const request = axios.create({ baseURL });

request.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const HALAMAN_PUBLIK = ["/masuk", "/tentang"];

createAuthRefresh(request, async () => {
  try {
    const { data } = await axios.post(`${baseURL}/auth/refresh`, {
      refresh_token: getRefreshToken(),
    });
    setTokens(data);
  } catch (error) {
    // only a rejected session logs the user out, not a dropped network
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      clearTokens();
      const { pathname, search } = window.location;
      if (!HALAMAN_PUBLIK.includes(pathname)) {
        const tujuan = encodeURIComponent(pathname + search);
        window.location.assign(`/masuk?tujuan=${tujuan}`);
      }
    }
    throw error;
  }
}, { deduplicateRefresh: false });

export async function masuk() {
  const config: AxiosAuthRefreshRequestConfig = { skipAuthRefresh: true };
  const { data } = await request.post("/auth/login", {}, config);
  setTokens(data);
}

export function tujuanAman(nilai: string | null) {
  if (!nilai) return "/";
  const url = new URL(nilai, window.location.origin);
  const internal =
    url.origin === window.location.origin && !url.pathname.startsWith("//");
  return internal ? url.pathname + url.search : "/";
}
```

`skipAuthRefresh` on the login matters because on a real API, a wrong password can also reply `401`, and that must not trigger a refresh.

Replace `src/main.ts`.

```ts
import { masuk, request, tujuanAman } from "./api";

document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
  <button id="masuk">Masuk</button>
  <button id="ambil">Ambil 3 data</button>
  <pre id="hasil"></pre>
`;

const hasil = document.querySelector("#hasil")!;

document.querySelector("#masuk")!.addEventListener("click", async () => {
  await masuk();
  const tujuan = new URLSearchParams(location.search).get("tujuan");
  if (tujuan) location.assign(tujuanAman(tujuan));
  else hasil.textContent = "Berhasil masuk";
});

document.querySelector("#ambil")!.addEventListener("click", async () => {
  try {
    const responses = await Promise.all(
      ["/profil", "/pesanan", "/notifikasi"].map((path) => request.get(path)),
    );
    hasil.textContent = JSON.stringify(responses.map((r) => r.data), null, 2);
  } catch {
    hasil.textContent = "Gagal mengambil data";
  }
});
```

The second button deliberately sends three requests at once to prove that the refresh is called only one time.

## Try it out

Run `node server.js` and `npm run dev` in two terminals. Open DevTools on the Network tab, click **Masuk**, wait more than 10 seconds, then click **Ambil 3 data**. You will see the requests fail with `401`, a single `/auth/refresh` call, and then all three requests are retried and succeed. Restart the server to wipe all tokens and test the redirect to the login page.

## Common errors

**Refresh is called over and over without stopping.** The refresh endpoint is being called through the same instance while `deduplicateRefresh` is `false`. Use plain `axios` for the refresh, or mark that request with `skipAuthRefresh: true`.

**Only one request succeeds and the rest stay 401.** That is how `deduplicateRefresh: true` behaves with parallel requests. Use the setting from this tutorial.

**The retried request still carries the old token.** The header was set once through `axios.create`. Move it into a request interceptor.

**The API replies `403` when the token expires.** By default only `401` is handled. Set `statusCodes: [401, 403]` in the options object, but only if `403` on your API really means the token has expired.

**The user gets logged out on their own when two tabs are open.** With rotation, two tabs can refresh at the same time using the same token. Coordinate them with the Web Locks API, or ask the backend to give the old token a short grace period.

**The browser reports Network Error instead of 401.** The server doesn't include CORS headers on error responses. Fix it on the server.

## Summary

A good refresh flow consists of a request interceptor that reads the latest token, a single refresh function that uses plain `axios`, an exception for the login request, and a redirect that only happens when the session is truly rejected. Keep in mind that all of this is only client-side convenience, and checking the token on every request remains the server's job.

## References

- [Axios, Interceptors](https://axios-http.com/docs/interceptors)
- [axios-auth-refresh on GitHub](https://github.com/Flyrell/axios-auth-refresh)
- [Vite, server.proxy](https://vite.dev/config/server-options.html#server-proxy)
- [MDN, Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
- [OWASP, Unvalidated Redirects and Forwards Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html)
