---
title: "Refresh Token Otomatis dengan Axios Interceptor"
description: Memperbarui access token saat API membalas 401, lalu mengulang request tanpa mengganggu pengguna.
date: 2026-12-16
thumbnail: /blog/refresh-token-otomatis-axios.webp
draft: true
---

Access token sengaja berumur pendek. Tanpa penanganan, pengguna terlempar ke halaman masuk di tengah mengisi form. `axios-auth-refresh` menangani ini: satu kali refresh, request lain yang gagal ikut menunggu lalu diulang.

```bash
npm i axios axios-auth-refresh
```

```ts
import axios from "axios";
import createAuthRefreshInterceptor from "axios-auth-refresh";
import { getToken, setToken, clearToken, getRefreshToken } from "./auth";

const baseURL = import.meta.env.VITE_API_URL;
export const request = axios.create({ baseURL });

// token dibaca setiap request, bukan sekali saat instance dibuat
request.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

createAuthRefreshInterceptor(request, async (failed) => {
  try {
    // axios polos, supaya 401 dari endpoint refresh tidak memicu refresh lagi
    const { data } = await axios.post(`${baseURL}/auth/refresh`, {
      refresh_token: getRefreshToken(),
    });
    setToken(data.access_token);
    failed.response.config.headers.Authorization = `Bearer ${data.access_token}`;
  } catch (error) {
    clearToken();
    window.location.assign("/masuk");
    throw error;
  }
});
```

Tiga hal yang perlu diperhatikan:

- Request login sebaiknya diberi `skipAuthRefresh: true`, agar kata sandi salah tidak memicu refresh.
- Halaman publik tidak perlu dialihkan ke halaman masuk ketika refresh gagal.
- Jika alamat tujuan setelah masuk diambil dari query string, terima hanya path internal agar tidak menjadi open redirect.

Penyimpanan token di `localStorage` dapat dibaca skrip apa pun di halaman. Jika backend mendukung, cookie `HttpOnly` lebih aman untuk refresh token.
