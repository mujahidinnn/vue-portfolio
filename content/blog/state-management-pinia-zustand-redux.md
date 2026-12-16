---
title: "State Management: Pinia, Zustand, dan Redux Toolkit"
description: Membangun keranjang belanja yang sama dengan Pinia, Zustand, dan Redux Toolkit, lalu membandingkan cara kerja dan kapan memilihnya.
date: 2026-12-16
thumbnail: /blog/state-management-pinia-zustand-redux.webp
---

Awalnya state cukup disimpan di dalam komponen. Lalu keranjang belanja perlu tampil di header, di halaman produk, dan di halaman checkout, dan kamu mulai mengoper props ke mana-mana. Di sinilah state management membantu. Kita akan membuat keranjang yang sama dengan tiga pustaka supaya perbedaannya terasa.

## Tujuan

Setiap versi keranjang punya:

- Tambah produk, jumlahnya naik kalau sudah ada
- Hapus produk
- Total harga yang dihitung otomatis
- Penyimpanan ke `localStorage`

## Prasyarat

- Node.js versi LTS terbaru
- Dasar TypeScript
- Dasar Vue untuk bagian Pinia, dasar React untuk dua bagian lainnya

## Kapan perlu state global

Tanyakan dulu: apakah state ini dipakai oleh banyak komponen yang berjauhan? Kalau hanya satu form atau satu dropdown, `ref` atau `useState` sudah cukup. Data dari server juga sebaiknya diurus pustaka data fetching seperti TanStack Query atau RTK Query, bukan disalin manual ke store.

Satu prinsip berlaku di semua pustaka: simpan data mentah, hitung turunannya. Total harga tidak perlu disimpan karena bisa dihitung dari isi keranjang.

## Langkah 1: Siapkan proyek

```bash
npm create vite@latest keranjang-vue -- --template vue-ts
cd keranjang-vue && npm install && npm install pinia
cd ..
npm create vite@latest keranjang-react -- --template react-ts
cd keranjang-react && npm install
npm install zustand @reduxjs/toolkit react-redux
```

Di kedua proyek, buat `src/types.ts` yang isinya sama:

```ts
export type Product = { id: number; name: string; price: number };
export type CartItem = Product & { qty: number };
```

## Langkah 2: Pinia untuk Vue

Buat `src/stores/cart.ts`:

```ts
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import type { CartItem, Product } from "../types";

export const useCartStore = defineStore("cart", () => {
  const items = ref<CartItem[]>(
    JSON.parse(localStorage.getItem("cart") ?? "[]"),
  );

  const total = computed(() =>
    items.value.reduce((sum, item) => sum + item.price * item.qty, 0),
  );

  function add(product: Product) {
    const found = items.value.find((item) => item.id === product.id);
    if (found) found.qty++;
    else items.value.push({ ...product, qty: 1 });
  }

  function remove(id: number) {
    items.value = items.value.filter((item) => item.id !== id);
  }

  watch(items, (value) => localStorage.setItem("cart", JSON.stringify(value)), {
    deep: true,
  });

  return { items, total, add, remove };
});
```

Ini gaya setup store: `ref` menjadi state, `computed` menjadi getter, dan fungsi menjadi action. Di Pinia, state boleh diubah langsung karena reaktivitas Vue yang melacaknya. Opsi `deep: true` diperlukan agar perubahan `qty` di dalam array ikut terpantau.

Daftarkan Pinia di `src/main.ts`:

```ts
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
```

Pakai di `src/App.vue`:

```vue
<script setup lang="ts">
import { useCartStore } from "./stores/cart";

const cart = useCartStore();
const products = [
  { id: 1, name: "Kopi", price: 25000 },
  { id: 2, name: "Teh", price: 15000 },
];
</script>

<template>
  <button v-for="p in products" :key="p.id" @click="cart.add(p)">
    Tambah {{ p.name }}
  </button>
  <ul>
    <li v-for="item in cart.items" :key="item.id">
      {{ item.name }} x {{ item.qty }}
      <button @click="cart.remove(item.id)">Hapus</button>
    </li>
  </ul>
  <p>Total: Rp{{ cart.total.toLocaleString("id-ID") }}</p>
</template>
```

Jangan melakukan destructuring biasa seperti `const { total } = cart`, karena reaktivitasnya hilang. Gunakan `storeToRefs(cart)` untuk state dan getter. Fungsi boleh diambil langsung.

## Langkah 3: Zustand untuk React

Pindah ke proyek React, buat `src/cartZustand.ts`:

```ts
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartItem, Product } from "./types";

type CartState = {
  items: CartItem[];
  add: (product: Product) => void;
  remove: (id: number) => void;
};

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      add: (product) =>
        set((state) => ({
          items: state.items.some((i) => i.id === product.id)
            ? state.items.map((i) =>
                i.id === product.id ? { ...i, qty: i.qty + 1 } : i,
              )
            : [...state.items, { ...product, qty: 1 }],
        })),
      remove: (id) =>
        set((state) => ({ items: state.items.filter((i) => i.id !== id) })),
    }),
    { name: "cart-zustand" },
  ),
);
```

Store Zustand adalah sebuah hook. Tidak perlu Provider. Pembaruannya harus immutable, artinya kita membuat array dan objek baru. Middleware `persist` mengurus `localStorage`.

Komponennya:

```tsx
const items = useCart((state) => state.items);
const add = useCart((state) => state.add);
const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
```

Fungsi di dalam `useCart(...)` disebut selector. Komponen hanya dirender ulang kalau nilai yang dipilih berubah. Kalau selector mengembalikan objek atau array baru, bungkus dengan `useShallow`.

## Langkah 4: Redux Toolkit

Redux Toolkit adalah cara resmi menulis Redux. Buat `src/store.ts`:

```ts
import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";
import type { CartItem, Product } from "./types";

const saved: CartItem[] = JSON.parse(
  localStorage.getItem("cart-redux") ?? "[]",
);

const cartSlice = createSlice({
  name: "cart",
  initialState: { items: saved },
  reducers: {
    add(state, action: PayloadAction<Product>) {
      const found = state.items.find((i) => i.id === action.payload.id);
      if (found) found.qty++;
      else state.items.push({ ...action.payload, qty: 1 });
    },
    remove(state, action: PayloadAction<number>) {
      state.items = state.items.filter((i) => i.id !== action.payload);
    },
  },
});

export const { add, remove } = cartSlice.actions;

export const store = configureStore({
  reducer: { cart: cartSlice.reducer },
});

store.subscribe(() => {
  localStorage.setItem(
    "cart-redux",
    JSON.stringify(store.getState().cart.items),
  );
});

export type RootState = ReturnType<typeof store.getState>;
export const useAppDispatch = useDispatch.withTypes<typeof store.dispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
```

Kode di reducer terlihat mengubah state secara langsung, tetapi Redux Toolkit memakai Immer sehingga hasilnya tetap immutable. Perubahan hanya lewat action yang dikirim dengan `dispatch`, jadi alurnya mudah dilacak di Redux DevTools.

## Langkah 5: Gabungkan di React

Redux butuh `Provider` di akar aplikasi. Kita tampilkan versi Zustand dan Redux berdampingan agar mudah dibandingkan. Kodenya ada di bagian berikut, lalu jalankan `npm run dev`.

## Kode lengkap

File `types.ts` ada di Langkah 1. Berikut isi proyek Vue.

`src/stores/cart.ts`

```ts
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import type { CartItem, Product } from "../types";

export const useCartStore = defineStore("cart", () => {
  const items = ref<CartItem[]>(
    JSON.parse(localStorage.getItem("cart") ?? "[]"),
  );

  const total = computed(() =>
    items.value.reduce((sum, item) => sum + item.price * item.qty, 0),
  );

  function add(product: Product) {
    const found = items.value.find((item) => item.id === product.id);
    if (found) found.qty++;
    else items.value.push({ ...product, qty: 1 });
  }

  function remove(id: number) {
    items.value = items.value.filter((item) => item.id !== id);
  }

  watch(items, (value) => localStorage.setItem("cart", JSON.stringify(value)), {
    deep: true,
  });

  return { items, total, add, remove };
});
```

`src/main.ts`

```ts
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
```

`src/App.vue`

```vue
<script setup lang="ts">
import { useCartStore } from "./stores/cart";

const cart = useCartStore();
const products = [
  { id: 1, name: "Kopi", price: 25000 },
  { id: 2, name: "Teh", price: 15000 },
];
</script>

<template>
  <button v-for="p in products" :key="p.id" @click="cart.add(p)">
    Tambah {{ p.name }}
  </button>
  <ul>
    <li v-for="item in cart.items" :key="item.id">
      {{ item.name }} x {{ item.qty }}
      <button @click="cart.remove(item.id)">Hapus</button>
    </li>
  </ul>
  <p>Total: Rp{{ cart.total.toLocaleString("id-ID") }}</p>
</template>
```

Lalu isi proyek React.

`src/cartZustand.ts`

```ts
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartItem, Product } from "./types";

type CartState = {
  items: CartItem[];
  add: (product: Product) => void;
  remove: (id: number) => void;
};

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      add: (product) =>
        set((state) => ({
          items: state.items.some((i) => i.id === product.id)
            ? state.items.map((i) =>
                i.id === product.id ? { ...i, qty: i.qty + 1 } : i,
              )
            : [...state.items, { ...product, qty: 1 }],
        })),
      remove: (id) =>
        set((state) => ({ items: state.items.filter((i) => i.id !== id) })),
    }),
    { name: "cart-zustand" },
  ),
);
```

`src/store.ts`

```ts
import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";
import type { CartItem, Product } from "./types";

const saved: CartItem[] = JSON.parse(
  localStorage.getItem("cart-redux") ?? "[]",
);

const cartSlice = createSlice({
  name: "cart",
  initialState: { items: saved },
  reducers: {
    add(state, action: PayloadAction<Product>) {
      const found = state.items.find((i) => i.id === action.payload.id);
      if (found) found.qty++;
      else state.items.push({ ...action.payload, qty: 1 });
    },
    remove(state, action: PayloadAction<number>) {
      state.items = state.items.filter((i) => i.id !== action.payload);
    },
  },
});

export const { add, remove } = cartSlice.actions;

export const store = configureStore({
  reducer: { cart: cartSlice.reducer },
});

store.subscribe(() => {
  localStorage.setItem(
    "cart-redux",
    JSON.stringify(store.getState().cart.items),
  );
});

export type RootState = ReturnType<typeof store.getState>;
export const useAppDispatch = useDispatch.withTypes<typeof store.dispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
```

`src/main.tsx`

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import App from "./App";
import { store } from "./store";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);
```

`src/App.tsx`

```tsx
import { useCart } from "./cartZustand";
import { add, remove, useAppDispatch, useAppSelector } from "./store";
import type { CartItem, Product } from "./types";

const products: Product[] = [
  { id: 1, name: "Kopi", price: 25000 },
  { id: 2, name: "Teh", price: 15000 },
];

type ViewProps = {
  title: string;
  items: CartItem[];
  onAdd: (product: Product) => void;
  onRemove: (id: number) => void;
};

function CartView({ title, items, onAdd, onRemove }: ViewProps) {
  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  return (
    <section>
      <h2>{title}</h2>
      {products.map((p) => (
        <button key={p.id} onClick={() => onAdd(p)}>
          Tambah {p.name}
        </button>
      ))}
      <ul>
        {items.map((i) => (
          <li key={i.id}>
            {i.name} x {i.qty}{" "}
            <button onClick={() => onRemove(i.id)}>Hapus</button>
          </li>
        ))}
      </ul>
      <p>Total: Rp{total.toLocaleString("id-ID")}</p>
    </section>
  );
}

function ZustandCart() {
  const items = useCart((state) => state.items);
  const addItem = useCart((state) => state.add);
  const removeItem = useCart((state) => state.remove);
  return (
    <CartView
      title="Zustand"
      items={items}
      onAdd={addItem}
      onRemove={removeItem}
    />
  );
}

function ReduxCart() {
  const items = useAppSelector((state) => state.cart.items);
  const dispatch = useAppDispatch();
  return (
    <CartView
      title="Redux Toolkit"
      items={items}
      onAdd={(p) => dispatch(add(p))}
      onRemove={(id) => dispatch(remove(id))}
    />
  );
}

export default function App() {
  return (
    <main>
      <ZustandCart />
      <ReduxCart />
    </main>
  );
}
```

## Perbandingan

| Aspek | Pinia | Zustand | Redux Toolkit |
| --- | --- | --- | --- |
| Framework | Vue | Utamanya React | Utamanya React |
| Provider | plugin di `main.ts` | tidak perlu | perlu |
| Cara mengubah state | langsung atau action | `set` immutable | action dan reducer |
| Jumlah kode | sedikit | paling sedikit | lebih banyak |
| Cocok untuk | hampir semua app Vue | app React kecil sampai menengah | tim besar dengan alur ketat |

Untuk Vue, pilihannya mudah karena Pinia adalah pustaka resmi. Untuk React, mulai dari Zustand kalau ingin ringkas. Pilih Redux Toolkit kalau kamu butuh aturan yang seragam, DevTools yang matang, atau RTK Query.

## Error yang sering muncul

**`getActivePinia() was called but there was no active Pinia`**. Store dipanggil sebelum `app.use(createPinia())`, biasanya di level atas sebuah file. Panggil di dalam komponen atau fungsi.

**`Maximum update depth exceeded` pada Zustand**. Selector membuat objek baru setiap render, misalnya `useCart((s) => ({ a: s.items }))`. Pilih satu per satu atau pakai `useShallow`.

**`could not find react-redux context value`**. `Provider` belum membungkus aplikasi.

**Data lama membuat aplikasi error**. Bentuk data di `localStorage` berubah. Hapus kuncinya lewat DevTools, atau pakai opsi `version` dan `migrate` pada `persist`.

**Tampilan tidak berubah di Zustand atau Redux**. Kamu mengubah objek lama di luar `set` atau di luar reducer. Selalu lewat keduanya.

## Ringkasan

Ketiga pustaka menjawab masalah yang sama: satu sumber data yang bisa dibaca banyak komponen. Bedanya ada pada seberapa ketat aturan mengubah data. Coba tambahkan tombol kurangi jumlah di ketiganya sebagai latihan.

Terima kasih sudah mampir, semoga bermanfaat.

## Referensi

- [Dokumentasi Pinia](https://pinia.vuejs.org/)
- [Dokumentasi Zustand](https://zustand.docs.pmnd.rs/)
- [Redux Toolkit](https://redux-toolkit.js.org/)
- [Redux dengan TypeScript](https://redux-toolkit.js.org/tutorials/typescript)
