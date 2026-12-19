---
title: "Realtime Data in React with WebSocket and Reconnect Tutorial"
description: Build a WebSocket hook that reconnects with growing delays and cleans up when the component closes.
date: 2026-12-16
thumbnail: /blog/websocket-react-dengan-reconnect.webp
---

In this tutorial you will build a fleet status page that receives data straight from a server over WebSocket. When the server goes down, the page shows a disconnected status, tries to reconnect with longer and longer delays, and starts receiving data again as soon as the server is back, with no reload needed.

Plain HTTP works in a question-and-answer pattern, where the browser asks, the server replies, and that is it. For data that keeps changing, you are forced to ask over and over. WebSocket opens a single two-way connection that stays alive, so the server can send at any time. The catch is that the connection will drop at some point, when a mobile network switches, a laptop goes to sleep, or the server is redeployed. That is the part we handle seriously.

## Prerequisites

- The latest Node.js LTS and npm.
- React basics, especially `useState`, `useEffect`, and `useRef`.
- TypeScript basics, including generics.

## 1. Set up the project

```bash
npm create vite@latest realtime-demo -- --template react-ts
cd realtime-demo
npm install
npm install -D ws
```

Browsers already have a built-in `WebSocket`, so the React app needs no extra library. The `ws` package is only used for the practice server.

## 2. Create the practice server

Create a `server.js` file at the project root. The Vite template uses ES modules, so `import` works right away.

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

Every second the server generates random data and broadcasts it to all clients. `wss.clients` holds the connections currently registered, and the `readyState` check prevents sending to a connection that is closing. Run it in a separate terminal.

```bash
node server.js
```

## 3. The simplest connection

Before adding reconnect, understand the four main events first. `open` signals that the connection is ready, `message` carries data, `error` reports a problem, and `close` signals that the connection has ended.

```tsx
useEffect(() => {
  const ws = new WebSocket("ws://localhost:8080");
  ws.onmessage = (e) => console.log(e.data);
  return () => ws.close();
}, []);
```

The cleanup function is a must. Without `ws.close()`, the connection stays alive after the component is gone. This code already receives data, but once the server goes down, it stays silent forever.

## 4. Add reconnect with growing delays

We only need to reconnect in the `close` event, because that event also fires after `error`. The delay must not stay fixed. If thousands of clients retry every second, a server that has just come back gets overwhelmed immediately. A common pattern is *exponential backoff*, which goes 1 second, 2, 4, 8, and so on up to a ceiling.

```ts
const jeda = Math.min(1000 * 2 ** percobaan, 30_000);
timer = setTimeout(sambung, jeda + Math.random() * 1000);
percobaan++;
```

The random addition at the end is called *jitter*. Its purpose is to keep clients that dropped at the same time from returning at the same time. `Math.min` keeps the delay at no more than 30 seconds, and `percobaan` (the attempt count) is reset to zero every time a connection opens successfully.

## 5. Wrap it in a hook

Create the file `src/useSocket.ts`.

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

There are three important decisions here. First, `handler` is stored in a ref so the connection is not recreated just because the callback function changes on every render. Second, the `selesai` flag (meaning done) separates an intentional close from a dropped connection. Without it, `ws.close()` in the cleanup would trigger a reconnect from a component that no longer exists. Third, `JSON.parse` is wrapped in `try` so a single broken message does not throw an error.

Keep in mind that `as` or the generic `T` does not check the data at runtime. If the server is not yours, validate the shape of the message before using it.

## 6. Show the data

Replace the content of `src/App.tsx`.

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

The data is stored as an object keyed by `id`, so updates overwrite the old entry and the list does not grow without bound. `setArmada` uses the function form so it always reads the latest state. The `role="status"` attribute makes changes in connection status get announced by screen readers.

## 7. Test the disconnect scenario

```bash
npm run dev
```

Open the app and the DevTools Network tab, then filter by the **WS** type to see incoming messages. Stop the server with `Ctrl+C`. The status becomes "terputus" (disconnected) and reconnect attempts show up with growing gaps. Start the server again, then wait until the status returns to "tersambung" (connected).

## Common errors

**"WebSocket is closed before the connection is established" in development mode.** `StrictMode` deliberately mounts, unmounts, and remounts the effect. The warning comes from the first connection being closed right away, and it does not appear in the production build.

**The connection keeps being recreated.** `url` changes on every render, for example because `Date.now()` is added to it. Make it a constant or compute it with `useMemo`.

**Fails to connect from an HTTPS page.** Browsers block `ws://` from a secure page. Use `wss://` in production.

**Drops after being idle for a while.** Proxies or load balancers often close idle connections. Send a periodic *heartbeat* from the server, for example with `ws.ping()`, or raise the proxy timeout.

**Data is missing after reconnecting.** WebSocket does not store messages while the client is disconnected. After the status returns to "tersambung", fetch the latest state through a REST API.

**Token in the URL.** The browser `WebSocket` API cannot send an `Authorization` header. Use a cookie, a one-time ticket, or a first authentication message, because query strings are easily written to logs.

## Summary

A realtime connection that is fit for use needs more than `new WebSocket`. You need reconnect with backoff and jitter, cleanup that does not trigger ghost connections, a status the user can see, and a way to fetch the data that was missed. If data only flows from the server to the browser, also consider Server-Sent Events, because `EventSource` already reconnects on its own.

## References

- [MDN, WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
- [MDN, Server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events)
- [React, useEffect](https://react.dev/reference/react/useEffect)
- [React, StrictMode](https://react.dev/reference/react/StrictMode)
- [ws on GitHub](https://github.com/websockets/ws)
