---
title: "Nuxt from Scratch, Building a Book Catalog App"
description: A Nuxt 4 tutorial for beginners covering file-based routing, layouts, a server API, useFetch, shared state, and SEO.
date: 2026-12-16
thumbnail: /blog/nuxt-dari-nol.webp
---

If you already know Vue, Nuxt is a pleasant next step. Routing, server-side rendering, and even API endpoints all live in one project. We will learn by building a small book catalog.

## Goals

The app we build has the following.

- A book list page with a search field
- A detail page for each book
- Our own API in the `server` folder
- A favorites list that survives page navigation
- A correct page title for SEO

## Prerequisites

- Node.js 24 or the latest LTS version
- Vue basics, meaning components, `ref`, `computed`, and `<script setup>`
- A terminal and a code editor

## 1. Create the project

```bash
npm create nuxt@latest katalog-buku
cd katalog-buku
npm run dev
```

When prompted, choose the minimal template and `npm` as the package manager. Open `http://localhost:3000` to see the starter page.

Since Nuxt 4, application code lives in the `app` folder, while server code lives in `server`. This is the structure we will build.

```text
katalog-buku/
|_ app/
|  |_ app.vue
|  |_ components/BookCard.vue
|  |_ composables/useFavorites.ts
|  |_ layouts/default.vue
|  |_ pages/index.vue
|  |_ pages/books/[id].vue
|_ server/
|  |_ api/books/index.get.ts
|  |_ api/books/[id].get.ts
|  |_ utils/books.ts
|_ shared/
|  |_ types/book.ts
|_ nuxt.config.ts
```

## 2. Layout and app.vue

Replace the contents of `app/app.vue`.

```vue
<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
```

`NuxtPage` renders the page that matches the URL. `NuxtLayout` wraps it in the same frame on every page.

Create `app/layouts/default.vue`.

```vue
<template>
  <div class="container">
    <header>
      <NuxtLink to="/">Katalog Buku</NuxtLink>
    </header>
    <main>
      <slot />
    </main>
  </div>
</template>
```

To move between pages, use `NuxtLink` instead of an `a` tag. The navigation happens without reloading the page.

## 3. Data and the server API

Create the type shared by the app and the server in `shared/types/book.ts`.

```ts
export interface Book {
  id: number;
  title: string;
  author: string;
  summary: string;
}
```

Files in `shared/types` are auto-imported on both sides. Next comes the sample data in `server/utils/books.ts`.

```ts
export const books: Book[] = [
  {
    id: 1,
    title: "Laskar Pelangi",
    author: "Andrea Hirata",
    summary: "Kisah sepuluh anak Belitung yang gigih bersekolah.",
  },
  {
    id: 2,
    title: "Bumi Manusia",
    author: "Pramoedya Ananta Toer",
    summary: "Perjalanan Minke di masa Hindia Belanda.",
  },
  {
    id: 3,
    title: "Negeri 5 Menara",
    author: "Ahmad Fuadi",
    summary: "Persahabatan dan mimpi enam santri.",
  },
];
```

The `server/utils` folder is also auto-imported. Now the endpoint for the book list, `server/api/books/index.get.ts`.

```ts
export default defineEventHandler((event) => {
  const q = String(getQuery(event).q ?? "").toLowerCase();
  return books.filter((book) => book.title.toLowerCase().includes(q));
});
```

The file name decides the address. `index.get.ts` in the `api/books` folder means `GET /api/books`. Then `server/api/books/[id].get.ts`.

```ts
export default defineEventHandler((event) => {
  const id = Number(getRouterParam(event, "id"));
  const book = books.find((item) => item.id === id);

  if (!book) {
    throw createError({ statusCode: 404, statusMessage: "Buku tidak ditemukan" });
  }
  return book;
});
```

Try opening `http://localhost:3000/api/books?q=bumi`. You will see JSON.

## 4. Favorites state

Create `app/composables/useFavorites.ts`.

```ts
export function useFavorites() {
  const ids = useState<number[]>("favorites", () => []);

  function toggle(id: number) {
    ids.value = ids.value.includes(id)
      ? ids.value.filter((item) => item !== id)
      : [...ids.value, id];
  }

  return { ids, toggle };
}
```

`useState` is reactive state that is safe for server-side rendering and is shared through the `"favorites"` key. Don't create a `ref` outside the function, because on the server its value can leak between visitors. This state is lost when the page reloads. If you want it to persist, store it in `localStorage` or a database.

## 5. Book card component

Create `app/components/BookCard.vue`.

```vue
<script setup lang="ts">
defineProps<{ book: Book }>();
const { ids, toggle } = useFavorites();
</script>

<template>
  <article class="card">
    <h2>
      <NuxtLink :to="`/books/${book.id}`">{{ book.title }}</NuxtLink>
    </h2>
    <p>{{ book.author }}</p>
    <button type="button" @click="toggle(book.id)">
      {{ ids.includes(book.id) ? "Hapus favorit" : "Favoritkan" }}
    </button>
  </article>
</template>
```

Components in `app/components` don't need to be imported. The same goes for composables in `app/composables`.

## 6. List page

Create `app/pages/index.vue`.

```vue
<script setup lang="ts">
const search = ref("");
const { data: books, error } = await useFetch("/api/books", {
  query: { q: search },
});
const { ids } = useFavorites();

useSeoMeta({
  title: "Daftar Buku",
  description: "Katalog buku sederhana dengan Nuxt",
});
</script>

<template>
  <h1>Daftar Buku</h1>
  <p>Favorit: {{ ids.length }}</p>
  <label for="search">Cari judul</label>
  <input id="search" v-model="search" type="search" />

  <p v-if="error">Gagal memuat data.</p>
  <p v-else-if="!books?.length">Buku tidak ditemukan.</p>
  <BookCard v-for="book in books" v-else :key="book.id" :book="book" />
</template>
```

`useFetch` fetches the data on the server when the first page is opened, then sends the result to the browser so it isn't fetched twice. Because `search` is passed as a `ref`, the request repeats automatically whenever its value changes. The type of `books` also follows what the endpoint returns, so you don't have to write it again.

## 7. Detail page

Create `app/pages/books/[id].vue`. The square brackets mark a dynamic part of the URL.

```vue
<script setup lang="ts">
const route = useRoute();
const { data: book, error } = await useFetch<Book>(
  `/api/books/${route.params.id}`,
);

if (error.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Buku tidak ditemukan",
    fatal: true,
  });
}

useSeoMeta({ title: () => book.value?.title ?? "Detail Buku" });
</script>

<template>
  <article v-if="book">
    <h1>{{ book.title }}</h1>
    <p>{{ book.author }}</p>
    <p>{{ book.summary }}</p>
    <NuxtLink to="/">Kembali</NuxtLink>
  </article>
</template>
```

`fatal: true` makes the error page show up when the navigation happens in the browser too.

## 8. Global settings and build

Edit `nuxt.config.ts`.

```ts
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  app: {
    head: {
      htmlAttrs: { lang: "id" },
      titleTemplate: "%s | Katalog Buku",
    },
  },
});
```

If your default file already has a `compatibilityDate`, keep its date. To check the production output, run the following.

```bash
npm run build
node .output/server/index.mjs
```

Open `http://localhost:3000` again, then right-click and choose view page source. The book titles are already in the HTML, which shows that server-side rendering works. If you want to check types, install `npm i -D vue-tsc typescript@5` and run `npx nuxt typecheck`.

## Full code

`app/app.vue`

```vue
<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
}
.container {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px;
}
.card {
  border: 1px solid #ccc;
  border-radius: 8px;
  padding: 12px;
  margin-top: 12px;
}
</style>
```

`app/layouts/default.vue`

```vue
<template>
  <div class="container">
    <header>
      <NuxtLink to="/">Katalog Buku</NuxtLink>
    </header>
    <main>
      <slot />
    </main>
  </div>
</template>
```

`shared/types/book.ts`

```ts
export interface Book {
  id: number;
  title: string;
  author: string;
  summary: string;
}
```

`server/utils/books.ts`

```ts
export const books: Book[] = [
  {
    id: 1,
    title: "Laskar Pelangi",
    author: "Andrea Hirata",
    summary: "Kisah sepuluh anak Belitung yang gigih bersekolah.",
  },
  {
    id: 2,
    title: "Bumi Manusia",
    author: "Pramoedya Ananta Toer",
    summary: "Perjalanan Minke di masa Hindia Belanda.",
  },
  {
    id: 3,
    title: "Negeri 5 Menara",
    author: "Ahmad Fuadi",
    summary: "Persahabatan dan mimpi enam santri.",
  },
];
```

`server/api/books/index.get.ts`

```ts
export default defineEventHandler((event) => {
  const q = String(getQuery(event).q ?? "").toLowerCase();
  return books.filter((book) => book.title.toLowerCase().includes(q));
});
```

`server/api/books/[id].get.ts`

```ts
export default defineEventHandler((event) => {
  const id = Number(getRouterParam(event, "id"));
  const book = books.find((item) => item.id === id);

  if (!book) {
    throw createError({ statusCode: 404, statusMessage: "Buku tidak ditemukan" });
  }
  return book;
});
```

`app/composables/useFavorites.ts`

```ts
export function useFavorites() {
  const ids = useState<number[]>("favorites", () => []);

  function toggle(id: number) {
    ids.value = ids.value.includes(id)
      ? ids.value.filter((item) => item !== id)
      : [...ids.value, id];
  }

  return { ids, toggle };
}
```

`app/components/BookCard.vue`

```vue
<script setup lang="ts">
defineProps<{ book: Book }>();
const { ids, toggle } = useFavorites();
</script>

<template>
  <article class="card">
    <h2>
      <NuxtLink :to="`/books/${book.id}`">{{ book.title }}</NuxtLink>
    </h2>
    <p>{{ book.author }}</p>
    <button type="button" @click="toggle(book.id)">
      {{ ids.includes(book.id) ? "Hapus favorit" : "Favoritkan" }}
    </button>
  </article>
</template>
```

`app/pages/index.vue`

```vue
<script setup lang="ts">
const search = ref("");
const { data: books, error } = await useFetch("/api/books", {
  query: { q: search },
});
const { ids } = useFavorites();

useSeoMeta({
  title: "Daftar Buku",
  description: "Katalog buku sederhana dengan Nuxt",
});
</script>

<template>
  <h1>Daftar Buku</h1>
  <p>Favorit: {{ ids.length }}</p>
  <label for="search">Cari judul</label>
  <input id="search" v-model="search" type="search" />

  <p v-if="error">Gagal memuat data.</p>
  <p v-else-if="!books?.length">Buku tidak ditemukan.</p>
  <BookCard v-for="book in books" v-else :key="book.id" :book="book" />
</template>
```

`app/pages/books/[id].vue`

```vue
<script setup lang="ts">
const route = useRoute();
const { data: book, error } = await useFetch<Book>(
  `/api/books/${route.params.id}`,
);

if (error.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Buku tidak ditemukan",
    fatal: true,
  });
}

useSeoMeta({ title: () => book.value?.title ?? "Detail Buku" });
</script>

<template>
  <article v-if="book">
    <h1>{{ book.title }}</h1>
    <p>{{ book.author }}</p>
    <p>{{ book.summary }}</p>
    <NuxtLink to="/">Kembali</NuxtLink>
  </article>
</template>
```

`nuxt.config.ts`

```ts
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  app: {
    head: {
      htmlAttrs: { lang: "id" },
      titleTemplate: "%s | Katalog Buku",
    },
  },
});
```

## Common errors

**The page still shows the Nuxt welcome screen**. `app.vue` doesn't contain `<NuxtPage />` yet.

**A 404 page even though the file exists**. Make sure it sits in `app/pages`, not `pages` at the project root.

**A hydration mismatch warning**. The HTML from the server differs from what the browser renders. The usual causes are `Math.random()`, the current time, or `localStorage` used during render. Move it into `onMounted` or wrap it in `<ClientOnly>`.

**`window is not defined`**. Code that needs the browser is running on the server. Call it inside `onMounted`.

**Data is fetched twice**. You are using `$fetch` directly in `<script setup>`. Use `useFetch` for the initial page data, and `$fetch` for actions such as a button click.

## Summary

You have now tried file-based routing, layouts, a server API, `useFetch`, `useState`, and `useSeoMeta`. As practice, add a form that creates books with `index.post.ts`, then store the data in a database so it isn't lost when the server restarts.

Thanks for stopping by, I hope this helps.

## References

- [Introduction to Nuxt](https://nuxt.com/docs/getting-started/introduction)
- [Data fetching](https://nuxt.com/docs/getting-started/data-fetching)
- [State management](https://nuxt.com/docs/getting-started/state-management)
- [Server in Nuxt](https://nuxt.com/docs/getting-started/server)
- [SEO and meta](https://nuxt.com/docs/getting-started/seo-meta)
