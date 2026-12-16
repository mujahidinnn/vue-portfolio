---
title: "Tutorial Data Realtime di React dengan WebSocket dan Reconnect"
description: Membuat hook WebSocket yang tersambung ulang dengan jeda bertahap dan bersih saat komponen ditutup.
date: 2026-12-16
thumbnail: /blog/websocket-react-dengan-reconnect.webp
---

Di tutorial ini kamu akan membuat halaman status armada yang menerima data langsung dari server lewat WebSocket. Saat server mati, halaman menampilkan status terputus, mencoba menyambung ulang dengan jeda yang makin panjang, dan kembali menerima data begitu server hidup, tanpa perlu dimuat ulang.

HTTP biasa bekerja dengan pola tanya-jawab, yaitu browser meminta, server menjawab, selesai. Untuk data yang berubah terus, kamu terpaksa bertanya berulang kali. WebSocket membuka satu koneksi dua arah yang tetap hidup, sehingga server bisa mengirim kapan saja. Masalahnya, koneksi itu pasti pernah putus, yaitu jaringan seluler berpindah, laptop masuk mode tidur, atau server di-deploy ulang. Bagian itulah yang kita tangani dengan serius.

## Prasyarat

- Node.js versi LTS terbaru dan npm.
- Dasar React, terutama `useState`, `useEffect`, dan `useRef`.
- Dasar TypeScript, termasuk generic.

## 1. Siapkan proyek

```bash
npm create vite@latest realtime-demo -- --template react-ts
cd realtime-demo
npm install
npm install -D ws
```

Browser sudah punya `WebSocket` bawaan, jadi aplikasi React tidak membutuhkan library tambahan. Paket `ws` hanya dipakai untuk server latihan.

## 2. Buat server latihan

Buat file `server.js` di akar proyek. Template Vite memakai ES module, sehingga `import` bisa langsung dipakai.

```js
import { WebSocketServer, WebSocket } from "ws";

const wss = new WebSocketServer({ port: 8080 });

setInterval(() => {
  const pesan = JSON.stringify({
    id: `ARM-${1 + Math.floor(Math.random() * 5)}`,
    kecepatan: Math.floor(Math.random() * 80),
    waktu: Date.now(),
  });

  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(pesan);
  }
}, 1000);

console.log("Server WebSocket di ws://localhost:8080");
```

Setiap detik server membuat data acak lalu menyiarkannya ke semua klien. `wss.clients` berisi koneksi yang sedang terdaftar, dan pengecekan `readyState` mencegah pengiriman ke koneksi yang sedang menutup. Jalankan di terminal terpisah.

```bash
node server.js
```

## 3. Koneksi paling sederhana

Sebelum menambahkan reconnect, pahami dulu empat event utama. `open` menandakan koneksi siap, `message` membawa data, `error` memberi tahu ada masalah, dan `close` menandakan koneksi berakhir.

```tsx
useEffect(() => {
  const ws = new WebSocket("ws://localhost:8080");
  ws.onmessage = (e) => console.log(e.data);
  return () => ws.close();
}, []);
```

Fungsi cleanup wajib ada. Tanpa `ws.close()`, koneksi tetap hidup setelah komponen hilang. Kode ini sudah menerima data, tetapi sekali server mati, ia diam selamanya.

## 4. Tambahkan reconnect dengan jeda bertahap

Kita hanya perlu menyambung ulang di event `close`, karena event itu juga terjadi setelah `error`. Jedanya tidak boleh tetap. Jika ribuan klien mencoba setiap detik, server yang baru hidup langsung kewalahan. Pola yang umum adalah *exponential backoff*. 1 detik, 2, 4, 8, dan seterusnya sampai batas atas.

```ts
const jeda = Math.min(1000 * 2 ** percobaan, 30_000);
timer = setTimeout(sambung, jeda + Math.random() * 1000);
percobaan++;
```

Tambahan acak di akhir disebut *jitter*. Tujuannya agar klien yang putus bersamaan tidak kembali bersamaan. `Math.min` menjaga jeda tidak lebih dari 30 detik, dan `percobaan` direset ke nol setiap koneksi berhasil terbuka.

## 5. Bungkus menjadi hook

Buat file `src/useSocket.ts`.

```ts
import { useEffect, useRef, useState } from "react";

export type StatusSocket = "menyambung" | "tersambung" | "terputus";

export function useSocket<T>(url: string, onMessage: (data: T) => void) {
  const [status, setStatus] = useState<StatusSocket>("menyambung");
  const handler = useRef(onMessage);

  useEffect(() => {
    handler.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    let ws: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let percobaan = 0;
    let selesai = false;

    const sambung = () => {
      setStatus("menyambung");
      ws = new WebSocket(url);

      ws.onopen = () => {
        percobaan = 0;
        setStatus("tersambung");
      };

      ws.onmessage = (event) => {
        let data: T;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        handler.current(data);
      };

      ws.onclose = () => {
        if (selesai) return;
        setStatus("terputus");
        const jeda = Math.min(1000 * 2 ** percobaan, 30_000);
        percobaan++;
        timer = setTimeout(sambung, jeda + Math.random() * 1000);
      };
    };

    sambung();

    return () => {
      selesai = true;
      clearTimeout(timer);
      ws.close();
    };
  }, [url]);

  return status;
}
```

Ada tiga keputusan penting di sini. Pertama, `handler` disimpan di ref agar koneksi tidak dibuat ulang hanya karena fungsi callback berganti di setiap render. Kedua, penanda `selesai` membedakan penutupan yang disengaja dari koneksi yang putus. Tanpanya, `ws.close()` di cleanup akan memicu reconnect dari komponen yang sudah tidak ada. Ketiga, `JSON.parse` dibungkus `try` sehingga satu pesan rusak tidak melempar error.

Perlu diingat, `as` atau generic `T` tidak memeriksa isi data saat runtime. Jika server bukan milikmu, validasi bentuk pesannya sebelum dipakai.

## 6. Tampilkan datanya

Ganti isi `src/App.tsx`.

```tsx
import { useState } from "react";
import { useSocket } from "./useSocket";

type Armada = { id: string; kecepatan: number; waktu: number };

const URL_SOCKET = "ws://localhost:8080";

export default function App() {
  const [armada, setArmada] = useState<Record<string, Armada>>({});

  const status = useSocket<Armada>(URL_SOCKET, (data) => {
    setArmada((lama) => ({ ...lama, [data.id]: data }));
  });

  const daftar = Object.values(armada).sort((a, b) => a.id.localeCompare(b.id));

  return (
    <main>
      <h1>Status Armada</h1>
      <p role="status">Koneksi: {status}</p>
      <ul>
        {daftar.map((item) => (
          <li key={item.id}>
            {item.id}: {item.kecepatan} km/jam (
            {new Date(item.waktu).toLocaleTimeString("id-ID")})
          </li>
        ))}
      </ul>
    </main>
  );
}
```

Data disimpan sebagai objek berdasarkan `id`, jadi pembaruan menimpa entri lama dan daftar tidak tumbuh tanpa batas. `setArmada` memakai bentuk fungsi agar selalu membaca state terbaru. Atribut `role="status"` membuat perubahan status koneksi diumumkan oleh pembaca layar.

## 7. Uji skenario putus

```bash
npm run dev
```

Buka aplikasi dan DevTools pada tab Network, lalu saring jenis **WS** untuk melihat pesan yang masuk. Matikan server dengan `Ctrl+C`. Status menjadi "terputus" dan percobaan sambung muncul dengan jarak yang makin jauh. Hidupkan lagi server, lalu tunggu sampai status kembali "tersambung".

## Error yang sering muncul

**"WebSocket is closed before the connection is established" di mode development.** `StrictMode` sengaja memasang, melepas, lalu memasang ulang effect. Peringatan itu berasal dari koneksi pertama yang langsung ditutup dan tidak muncul di build produksi.

**Koneksi terus dibuat ulang.** `url` berubah di setiap render, misalnya karena ditambah `Date.now()`. Jadikan konstanta atau hitung dengan `useMemo`.

**Gagal tersambung dari halaman HTTPS.** Browser memblokir `ws://` dari halaman aman. Gunakan `wss://` di produksi.

**Putus setelah diam beberapa waktu.** Proxy atau load balancer sering menutup koneksi yang menganggur. Kirim *heartbeat* berkala dari server, misalnya dengan `ws.ping()`, atau naikkan batas waktu proxy.

**Data hilang setelah tersambung lagi.** WebSocket tidak menyimpan pesan selama klien putus. Setelah status kembali "tersambung", ambil keadaan terbaru lewat REST API.

**Token di URL.** API `WebSocket` di browser tidak bisa mengirim header `Authorization`. Gunakan cookie, tiket sekali pakai, atau pesan autentikasi pertama, karena query string mudah tercatat di log.

## Rangkuman

Koneksi realtime yang layak pakai membutuhkan lebih dari `new WebSocket`. Kamu memerlukan reconnect dengan backoff dan jitter, cleanup yang tidak memicu koneksi hantu, status yang terlihat oleh pengguna, dan cara mengambil data yang terlewat. Jika data hanya mengalir dari server ke browser, pertimbangkan juga Server-Sent Events, karena `EventSource` sudah menyambung ulang sendiri.

## Referensi

- [MDN, WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
- [MDN, Server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events)
- [React, useEffect](https://react.dev/reference/react/useEffect)
- [React, StrictMode](https://react.dev/reference/react/StrictMode)
- [ws di GitHub](https://github.com/websockets/ws)
