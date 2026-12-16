---
title: "Refresh Token Otomatis dengan Axios Interceptor"
description: Memperbarui access token saat API membalas 401, lalu mengulang request tanpa mengganggu pengguna.
date: 2026-12-16
thumbnail: /blog/refresh-token-otomatis-axios.webp
---

Di tutorial ini kamu akan membuat klien HTTP yang memperbarui access token secara otomatis. Saat API membalas `401`, klien meminta token baru, mengulang request yang gagal, dan pengguna tidak menyadari apa pun. Jika refresh token juga sudah tidak berlaku, barulah pengguna diarahkan ke halaman masuk.

Access token sengaja berumur pendek agar dampaknya kecil jika bocor. Tanpa penanganan otomatis, pengguna bisa terlempar keluar di tengah mengisi form panjang. Refresh token, yang umurnya lebih panjang, dipakai hanya untuk menukar token baru.

## Prasyarat

- Node.js versi LTS terbaru dan npm.
- Dasar TypeScript, `async`/`await`, dan Promise.
- Paham cara mengirim request dengan Axios.

## 1. Siapkan proyek

```bash
npm create vite@latest token-demo -- --template vanilla-ts
cd token-demo
npm install
npm install axios axios-auth-refresh
```

Kita memakai `axios-auth-refresh` versi 5 karena bagian tersulit sudah ditanganinya. Hanya satu refresh yang berjalan walaupun banyak request gagal bersamaan, dan request lain menunggu sampai token baru tersedia.

## 2. Buat API tiruan

Agar bisa diikuti tanpa backend sungguhan, buat `server.js` di akar proyek. Access token di sini sengaja hanya berumur 10 detik.

```js
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const access = new Map(); // token -> waktu kedaluwarsa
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
    // sekali pakai: token lama langsung dicabut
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

Server ini menerapkan *rotation*. Setiap refresh menghasilkan refresh token baru dan yang lama dicabut. Perilaku itu umum di server autentikasi, dan menjadi alasan kedua refresh tidak boleh berjalan bersamaan. Login di sini tidak memeriksa kata sandi karena hanya untuk latihan.

Arahkan request `/api` ke server tersebut lewat `vite.config.ts`, sehingga tidak perlu mengatur CORS.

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

## 3. Kumpulkan akses token di satu tempat

Buat `src/auth.ts`.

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

Seluruh aplikasi membaca dan menulis token lewat fungsi ini. Kalau nanti cara penyimpanannya berubah, hanya satu file yang disentuh. `localStorage` dapat dibaca skrip apa pun di halaman, jadi celah XSS berarti token ikut terbaca. Jika backend mendukung, simpan refresh token di cookie `HttpOnly`, `Secure`, dan `SameSite`.

## 4. Pasang token di setiap request

Buat `src/api.ts`.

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

Token dibaca di dalam interceptor, bukan sekali saat instance dibuat. Dengan begitu, request yang diulang setelah refresh otomatis membawa token terbaru.

## 5. Tambahkan refresh otomatis

Ubah baris import di `src/api.ts`, lalu tambahkan kode berikut di bawahnya.

```ts
import { createAuthRefresh } from "axios-auth-refresh";

createAuthRefresh(request, async () => {
  const { data } = await axios.post(`${baseURL}/auth/refresh`, {
    refresh_token: getRefreshToken(),
  });
  setTokens(data);
}, { deduplicateRefresh: false });
```

Fungsi ini dipanggil ketika request lewat `request` mendapat `401`. Setelah Promise-nya selesai, library mengulang request yang gagal. Perhatikan bahwa refresh memakai `axios` polos, bukan `request`, agar `401` dari endpoint refresh tidak masuk ke interceptor yang sama. Versi akhir di bawah menambahkan penanganan kegagalan.

Opsi `deduplicateRefresh: false` perlu penjelasan karena namanya mengecoh. Dengan nilai bawaan (`true`), library menahan request *baru* selama refresh, tetapi request yang sudah terlanjur terkirim dan baru menerima `401` pada saat itu langsung ditolak tanpa diulang. Dengan `false`, request tersebut ikut menunggu Promise refresh yang sama lalu diulang, sehingga endpoint refresh tetap tidak dipanggil berkali-kali untuk satu rombongan request. Karena pengaman bawaannya dilepas, refresh wajib memakai `axios` polos seperti di atas.

## 6. Arahkan ke halaman masuk dengan aman

Jika refresh gagal, simpan alamat saat ini supaya pengguna bisa kembali setelah masuk. Alamat dari query string bisa dimanipulasi, jadi terima hanya alamat internal.

```ts
export function tujuanAman(nilai: string | null) {
  if (!nilai) return "/";
  const url = new URL(nilai, window.location.origin);
  const internal =
    url.origin === window.location.origin && !url.pathname.startsWith("//");
  return internal ? url.pathname + url.search : "/";
}
```

Tanpa pemeriksaan ini, tautan seperti `/masuk?tujuan=https://situs-jahat.example` akan mengirim korban ke situs lain setelah berhasil masuk. Celah ini dikenal sebagai *open redirect*.

## Kode akhir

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
    // hanya sesi yang ditolak yang mengeluarkan pengguna, bukan jaringan putus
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

`skipAuthRefresh` pada login penting, yaitu di API sungguhan, kata sandi salah juga bisa membalas `401`, dan itu tidak boleh memicu refresh.

Ganti `src/main.ts`.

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

Tombol kedua sengaja mengirim tiga request sekaligus untuk membuktikan bahwa refresh hanya dipanggil satu kali.

## Uji hasilnya

Jalankan `node server.js` dan `npm run dev` di dua terminal. Buka DevTools pada tab Network, klik **Masuk**, tunggu lebih dari 10 detik, lalu klik **Ambil 3 data**. Kamu akan melihat request yang gagal dengan `401`, satu panggilan `/auth/refresh`, lalu ketiga request diulang dan berhasil. Restart server untuk menghapus semua token dan menguji pengalihan ke halaman masuk.

## Error yang sering muncul

**Refresh dipanggil berulang tanpa henti.** Endpoint refresh dipanggil lewat instance yang sama padahal `deduplicateRefresh` bernilai `false`. Gunakan `axios` polos untuk refresh, atau tandai request-nya dengan `skipAuthRefresh: true`.

**Hanya satu request yang berhasil, sisanya tetap 401.** Itu perilaku `deduplicateRefresh: true` terhadap request paralel. Pakai pengaturan seperti di tutorial ini.

**Request ulang masih membawa token lama.** Header dipasang sekali lewat `axios.create`. Pindahkan ke request interceptor.

**API membalas `403` saat token kedaluwarsa.** Secara bawaan hanya `401` yang ditangani. Atur `statusCodes: [401, 403]` pada objek opsi, tetapi hanya jika `403` di API-mu memang berarti token habis.

**Pengguna keluar sendiri saat membuka dua tab.** Dengan rotation, dua tab bisa me-refresh bersamaan memakai token yang sama. Koordinasikan dengan Web Locks API, atau minta backend memberi tenggang singkat untuk token lama.

**Browser melaporkan Network Error, bukan 401.** Server tidak menyertakan header CORS pada respons error. Perbaiki di server.

## Rangkuman

Alur refresh yang baik terdiri dari request interceptor yang membaca token terbaru, satu fungsi refresh yang memakai `axios` polos, pengecualian untuk request login, dan pengalihan yang hanya terjadi ketika sesi benar-benar ditolak. Ingat bahwa semua ini hanya kenyamanan di sisi klien; pemeriksaan token tetap tugas server di setiap request.

## Referensi

- [Axios, Interceptors](https://axios-http.com/docs/interceptors)
- [axios-auth-refresh di GitHub](https://github.com/Flyrell/axios-auth-refresh)
- [Vite, server.proxy](https://vite.dev/config/server-options.html#server-proxy)
- [MDN, Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
- [OWASP, Unvalidated Redirects and Forwards Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html)
