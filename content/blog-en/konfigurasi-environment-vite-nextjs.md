---
title: "Configuring Environment Variables in Vite and Next.js"
description: The difference between public and secret variables, .env files per environment, and validation when the app starts.
date: 2026-12-16
thumbnail: /blog/konfigurasi-environment-vite-nextjs.webp
---

In this tutorial you will set up a tidy environment configuration in two projects. A React app with Vite and a Next.js app. The end result is different values for development and production, a firm separation between public and secret variables, and validation that stops the app with a clear message if any value is empty or wrong.

An API URL, an analytics ID, or a database address differs in each environment. If written directly in the code, every move to another environment means changing code, and secrets risk ending up in Git.

## Prerequisites

- The latest Node.js LTS and npm.
- React and TypeScript basics.
- Git installed.

## 1. First understand what is public

| Tool | Goes into the browser bundle if it starts with | How to read it |
| --- | --- | --- |
| Vite | `VITE_` | `import.meta.env.VITE_API_URL` |
| Next.js | `NEXT_PUBLIC_` | `process.env.NEXT_PUBLIC_API_URL` |

That prefix isn't a safeguard, it's permission to be sent to the browser. Anything that goes into the bundle can be read by visitors through DevTools. Database passwords, payment secret keys, and token signing keys must not use that prefix.

## 2. Set up the Vite project

```bash
npm create vite@latest env-demo -- --template react-ts
cd env-demo
npm install
npm install zod
```

Vite already reads `.env` files without any extra package. `zod` is used to validate their contents.

## 3. Create a file per environment

```bash
# .env : default values for all modes
VITE_APP_NAME="Env Demo"

# .env.development : used by npm run dev
VITE_API_URL=http://localhost:4000

# .env.production : used by npm run build
VITE_API_URL=https://api.example.com
```

Those three blocks are three separate files at the project root, next to `package.json`. When a variable name is the same, a mode specific file like `.env.production` beats `.env`. A variable that already exists in the process environment, for example one set in a CI service, beats the contents of every file.

For values that belong only to your own computer, use `.env.local` or `.env.development.local`. The Vite template already ignores `*.local` in `.gitignore`. The files above are safe to commit **only** because they hold public values.

Also create a `.env.example` containing the list of variable names without secret values, so team members know what to fill in.

```bash
VITE_APP_NAME=
VITE_API_URL=
```

## 4. Validate in one place

Create `src/env.ts`.

```ts
import { z } from "zod";

const skema = z.object({
  VITE_APP_NAME: z.string().min(1),
  VITE_API_URL: z.url(),
});

const hasil = skema.safeParse(import.meta.env);

if (!hasil.success) {
  throw new Error(`Environment tidak valid:\n${z.prettifyError(hasil.error)}`);
}

export const env = hasil.data;
```

`safeParse` checks all the variables at once, so you get a complete list of what's wrong instead of one at a time. Other components just import `env` and get the `string` type without a bang or a fallback value. Use it in `src/App.tsx`.

```tsx
import { env } from "./env";

export default function App() {
  return (
    <main>
      <h1>{env.VITE_APP_NAME}</h1>
      <p>API: {env.VITE_API_URL}</p>
    </main>
  );
}
```

## 5. Fail the build if the config is wrong

The validation in `src/env.ts` only runs when the page is opened. To catch mistakes at build time, also check in `vite.config.ts` using `loadEnv`.

```ts
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  for (const nama of ["VITE_APP_NAME", "VITE_API_URL"]) {
    if (!env[nama]) throw new Error(`Variabel ${nama} belum diisi (mode ${mode})`);
  }

  return { plugins: [react()] };
});
```

The config file doesn't get `import.meta.env` from the `.env` files, so `loadEnv` is needed. By default this function only returns variables with the `VITE_` prefix.

The `import.meta.env` values are baked into the JavaScript at build time. Changing a variable on the server after the build has no effect, and the app has to be rebuilt.

## 6. Apply it in Next.js

```bash
npx create-next-app@latest env-next --ts --app --src-dir
cd env-next
npm install zod server-only
```

Next.js also reads `.env`, `.env.development`, `.env.production`, and `.env.local`. Fill `.env.local` like this.

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000
DATABASE_URL=postgres://user:password@localhost:5432/contoh
```

The default `.gitignore` from `create-next-app` ignores `.env*` files. If you want to commit `.env.example`, add the line `!.env.example`.

Split the public and secret schemas into two files. First, `src/env/client.ts`.

```ts
import { z } from "zod";

export const clientEnv = z
  .object({ NEXT_PUBLIC_API_URL: z.url() })
  .parse({
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  });
```

The variable name must be written out in full. Next.js replaces the text `process.env.NEXT_PUBLIC_API_URL` at build time, so dynamic access like `process.env[nama]` or passing `process.env` straight into the schema will give `undefined` in the browser.

Second, `src/env/server.ts`.

```ts
import "server-only";
import { z } from "zod";

export const serverEnv = z
  .object({ DATABASE_URL: z.url() })
  .parse(process.env);
```

The `server-only` import makes the build fail if this file gets imported by a Client Component. It's a safety net that's far more reliable than depending on memory.

Replace `src/app/page.tsx` to use both.

```tsx
import { connection } from "next/server";
import { clientEnv } from "@/env/client";
import { serverEnv } from "@/env/server";

export default async function Page() {
  await connection();
  const host = new URL(serverEnv.DATABASE_URL).host;

  return (
    <main>
      <p>API publik: {clientEnv.NEXT_PUBLIC_API_URL}</p>
      <p>Host database: {host}</p>
    </main>
  );
}
```

`await connection()` marks the page to be rendered when a request comes in, so server variables are read from the running environment instead of being frozen at build time. This page shows the host only as a demonstration. In a real app, don't send infrastructure details to visitors.

Finally, so the public variables are checked from build time, import the schema in `next.config.ts`.

```ts
import type { NextConfig } from "next";
import "./src/env/client";

const nextConfig: NextConfig = {};

export default nextConfig;
```

## 7. Test the result

In the Vite project, empty `VITE_API_URL` in `.env.development`, then run `npm run dev`. The server should stop with a message that names the variable. In Next.js, fill the URL with random text and run `npm run build`. Zod will report the invalid format.

## Common errors

**The value is always `undefined` in the browser.** The prefix is wrong or missing.

**Changes to `.env` have no effect.** Restart the dev server, and for production rebuild.

**Numbers or booleans behave strangely.** All environment variables are strings, so `"false"` is truthy. Use `z.coerce.number()` or `z.stringbool()`.

**The same Docker image is used for staging and production, but the URL doesn't change.** Public variables are already baked in at build time. Build an image per environment, or send the value from the server at runtime.

**A secret was already committed.** Rotate the key right away. Deleting the file in a later commit doesn't remove it from the Git history.

## Summary

Give the public prefix only to values that anyone is allowed to see, keep local values in files that aren't committed, validate in one module, and make sure mistakes show up at build time. In Next.js, separate the server and client modules and protect the server module with `server-only`.

## References

- [Vite, Env Variables and Modes](https://vite.dev/guide/env-and-mode)
- [Vite, Using environment variables in config](https://vite.dev/config/)
- [Next.js, Environment Variables](https://nextjs.org/docs/app/guides/environment-variables)
- [Next.js, connection](https://nextjs.org/docs/app/api-reference/functions/connection)
- [Zod](https://zod.dev)
