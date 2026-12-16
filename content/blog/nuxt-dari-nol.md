---
title: "Nuxt dari Nol: Membangun Aplikasi Katalog Buku"
description: Tutorial Nuxt 4 untuk pemula, mencakup routing berbasis file, layout, server API, useFetch, state bersama, dan SEO.
date: 2026-12-16
thumbnail: /blog/nuxt-dari-nol.webp
---

Kalau kamu sudah mengenal Vue, Nuxt adalah langkah berikutnya yang enak. Routing, rendering di server, sampai endpoint API sudah tersedia dalam satu proyek. Kita akan belajar sambil membuat katalog buku kecil.

## Tujuan

Aplikasi yang kita buat punya:

- Halaman daftar buku dengan kolom pencarian
- Halaman detail tiap buku
- API sendiri di folder `server`
- Daftar favorit yang tetap ada saat pindah halaman
- Judul halaman yang benar untuk SEO

## Prasyarat

- Node.js 24 atau versi LTS terbaru
- Dasar Vue: komponen, `ref`, `computed`, dan `<script setup>`
- Terminal dan editor kode

## Langkah 1: Buat proyek

```bash
npm create nuxt@latest katalog-buku
cd katalog-buku
npm run dev
```

Saat ditanya, pilih template minimal dan `npm` sebagai package manager. Buka `http://localhost:3000` untuk melihat halaman awal.

Sejak Nuxt 4, kode aplikasi berada di folder `app`, sedangkan kode server ada di `server`. Struktur yang akan kita bangun:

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

## Langkah 2: Layout dan app.vue

Ganti isi `app/app.vue`:

```vue
<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
```

`NuxtPage` menampilkan halaman sesuai URL. `NuxtLayout` membungkusnya dengan kerangka yang sama di semua halaman.

Buat `app/layouts/default.vue`:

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

Untuk berpindah halaman, pakai `NuxtLink`, bukan tag `a`. Perpindahannya terjadi tanpa memuat ulang halaman.

## Langkah 3: Data dan server API

Buat tipe yang dipakai bersama oleh aplikasi dan server di `shared/types/book.ts`:

```ts
export interface Book {
  id: number;
  title: string;
  author: string;
  summary: string;
}
```

File di `shared/types` diimpor otomatis di kedua sisi. Selanjutnya data contoh di `server/utils/books.ts`:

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

Folder `server/utils` juga diimpor otomatis. Sekarang endpoint daftar buku, `server/api/books/index.get.ts`:

```ts
export default defineEventHandler((event) => {
  const q = String(getQuery(event).q ?? "").toLowerCase();
  return books.filter((book) => book.title.toLowerCase().includes(q));
});
```

Nama file menentukan alamatnya. `index.get.ts` di folder `api/books` berarti `GET /api/books`. Lalu `server/api/books/[id].get.ts`:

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

Coba buka `http://localhost:3000/api/books?q=bumi`. Kamu akan melihat JSON.

## Langkah 4: State favorit

Buat `app/composables/useFavorites.ts`:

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

`useState` adalah state reaktif yang aman untuk server side rendering dan dibagikan lewat kunci `"favorites"`. Jangan membuat `ref` di luar fungsi, karena di server nilainya bisa terbagi antar pengunjung. State ini hilang saat halaman dimuat ulang. Kalau ingin permanen, simpan di `localStorage` atau database.

## Langkah 5: Komponen kartu buku

Buat `app/components/BookCard.vue`:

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

Komponen di `app/components` tidak perlu diimpor. Begitu juga composable di `app/composables`.

## Langkah 6: Halaman daftar

Buat `app/pages/index.vue`:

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

`useFetch` mengambil data di server saat halaman pertama dibuka, lalu hasilnya dikirim ke browser sehingga tidak diambil dua kali. Karena `search` diberikan sebagai `ref`, permintaan diulang otomatis setiap kali isinya berubah. Tipe `books` juga mengikuti isi endpoint tanpa kamu tulis ulang.

## Langkah 7: Halaman detail

Buat `app/pages/books/[id].vue`. Tanda kurung siku berarti bagian URL yang dinamis.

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

`fatal: true` membuat halaman error tampil juga saat navigasi terjadi di browser.

## Langkah 8: Pengaturan global dan build

Ubah `nuxt.config.ts`:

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

Kalau file bawaan kamu sudah punya `compatibilityDate`, biarkan tanggalnya. Untuk memeriksa hasil produksi:

```bash
npm run build
node .output/server/index.mjs
```

Buka kembali `http://localhost:3000`, lalu klik kanan dan pilih lihat sumber halaman. Judul buku sudah ada di HTML, tanda bahwa rendering di server berjalan. Jika ingin memeriksa tipe, pasang `npm i -D vue-tsc typescript@5` lalu jalankan `npx nuxt typecheck`.

## Kode lengkap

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

## Error yang sering muncul

**Halaman masih menampilkan layar sambutan Nuxt**. `app.vue` belum berisi `<NuxtPage />`.

**Halaman 404 padahal file sudah dibuat**. Pastikan letaknya `app/pages`, bukan `pages` di root proyek.

**Peringatan hydration mismatch**. HTML dari server berbeda dengan hasil di browser. Penyebab umumnya memakai `Math.random()`, waktu saat ini, atau `localStorage` saat render. Pindahkan ke `onMounted` atau bungkus dengan `<ClientOnly>`.

**`window is not defined`**. Kode yang butuh browser dijalankan di server. Panggil di dalam `onMounted`.

**Data diambil dua kali**. Kamu memakai `$fetch` langsung di `<script setup>`. Gunakan `useFetch` untuk data awal halaman, dan `$fetch` untuk aksi seperti klik tombol.

## Ringkasan

Kamu sudah mencoba routing berbasis file, layout, server API, `useFetch`, `useState`, dan `useSeoMeta`. Sebagai latihan, tambahkan form untuk menambah buku dengan `index.post.ts`, lalu simpan datanya ke database agar tidak hilang saat server dimulai ulang.

Terima kasih sudah mampir, semoga bermanfaat.

## Referensi

- [Pengenalan Nuxt](https://nuxt.com/docs/getting-started/introduction)
- [Data fetching](https://nuxt.com/docs/getting-started/data-fetching)
- [State management](https://nuxt.com/docs/getting-started/state-management)
- [Server di Nuxt](https://nuxt.com/docs/getting-started/server)
- [SEO dan meta](https://nuxt.com/docs/getting-started/seo-meta)
