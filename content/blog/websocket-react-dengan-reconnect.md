---
title: "Tutorial Data Realtime di React dengan WebSocket dan Reconnect"
description: Membuat hook WebSocket yang tersambung ulang dengan jeda bertahap dan bersih saat komponen ditutup.
date: 2026-12-16
thumbnail: /blog/websocket-react-dengan-reconnect.webp
draft: true
---

WebSocket cocok untuk notifikasi, posisi armada, atau status yang berubah terus. Bagian yang sering terlewat adalah koneksi yang putus.

## 1. Hook

```ts
import { useEffect, useRef, useState } from "react";

export function useSocket<T>(url: string, onMessage: (data: T) => void) {
  const [tersambung, setTersambung] = useState(false);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    let ws: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let percobaan = 0;
    let selesai = false;

    const sambung = () => {
      ws = new WebSocket(url);
      ws.onopen = () => {
        percobaan = 0;
        setTersambung(true);
      };
      ws.onmessage = (e) => handler.current(JSON.parse(e.data));
      ws.onclose = () => {
        setTersambung(false);
        if (selesai) return;
        const jeda = Math.min(1000 * 2 ** percobaan++, 30_000);
        timer = setTimeout(sambung, jeda + Math.random() * 500);
      };
    };

    sambung();
    return () => {
      selesai = true;
      clearTimeout(timer);
      ws.close();
    };
  }, [url]);

  return tersambung;
}
```

Jeda yang membesar dan sedikit acak mencegah semua klien menyerbu server bersamaan setelah server hidup lagi.

## 2. Catatan

- Pakai `wss://` di produksi.
- Pesan yang terkirim selama putus akan hilang. Ambil ulang data lewat API setelah tersambung.
- Jika data hanya mengalir dari server ke browser, pertimbangkan Server-Sent Events. `EventSource` sudah menyambung ulang sendiri.
