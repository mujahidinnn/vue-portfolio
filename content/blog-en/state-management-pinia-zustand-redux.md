---
title: "State Management, Pinia, Zustand, and Redux Toolkit"
description: Building the same shopping cart with Pinia, Zustand, and Redux Toolkit, then comparing how they work and when to pick each one.
date: 2026-12-16
thumbnail: /blog/state-management-pinia-zustand-redux.webp
---

At first, keeping state inside a component is enough. Then the shopping cart needs to show up in the header, on the product page, and on the checkout page, and you start passing props everywhere. This is where state management helps. We will build the same cart with three libraries so the differences are easy to feel.

## Goals

Every version of the cart has these.

- Add a product, with the quantity going up if it already exists
- Remove a product
- A total price that is calculated automatically
- Saving to `localStorage`

## Prerequisites

- The latest Node.js LTS
- TypeScript basics
- Vue basics for the Pinia part, React basics for the other two

## When you need global state

Ask yourself first. Is this state used by many components that are far apart? If it is only one form or one dropdown, `ref` or `useState` is enough. Data from the server is also better handled by a data fetching library such as TanStack Query or RTK Query, instead of being copied manually into a store.

One principle applies to every library. Store the raw data and compute whatever is derived from it. The total price does not need to be stored because it can be calculated from the contents of the cart.

## 1. Set up the project

```bash
npm create vite@latest keranjang-vue -- --template vue-ts
cd keranjang-vue && npm install && npm install pinia
cd ..
npm create vite@latest keranjang-react -- --template react-ts
cd keranjang-react && npm install
npm install zustand @reduxjs/toolkit react-redux
```

In both projects, create a `src/types.ts` with the same content.

```ts
export type Product = { id: number; name: string; price: number };
export type CartItem = Product & { qty: number };
```

## 2. Pinia for Vue

Create `src/stores/cart.ts`.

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

This is the setup store style. `ref` becomes the state, `computed` becomes the getter, and functions become actions. In Pinia, state can be changed directly because Vue's reactivity tracks it. The `deep: true` option is needed so that changes to `qty` inside the array are picked up too.

Register Pinia in `src/main.ts`.

```ts
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
```

Use it in `src/App.vue`.

```vue
<script setup lang="ts">
import { useCartStore } from "./stores/cart";

const cart = useCartStore();
const products = [
  { id: 1, name: "Coffee", price: 25000 },
  { id: 2, name: "Tea", price: 15000 },
];
</script>

<template>
  <button v-for="p in products" :key="p.id" @click="cart.add(p)">
    Add {{ p.name }}
  </button>
  <ul>
    <li v-for="item in cart.items" :key="item.id">
      {{ item.name }} x {{ item.qty }}
      <button @click="cart.remove(item.id)">Remove</button>
    </li>
  </ul>
  <p>Total: Rp{{ cart.total.toLocaleString("id-ID") }}</p>
</template>
```

Do not use plain destructuring such as `const { total } = cart`, because the reactivity is lost. Use `storeToRefs(cart)` for state and getters. Functions can be taken directly.

## 3. Zustand for React

Switch to the React project and create `src/cartZustand.ts`.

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

A Zustand store is a hook. No Provider is needed. Updates have to be immutable, meaning we create new arrays and objects. The `persist` middleware takes care of `localStorage`.

The component.

```tsx
const items = useCart((state) => state.items);
const add = useCart((state) => state.add);
const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
```

The function inside `useCart(...)` is called a selector. The component only re-renders when the selected value changes. If a selector returns a new object or array, wrap it with `useShallow`.

## 4. Redux Toolkit

Redux Toolkit is the official way to write Redux. Create `src/store.ts`.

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

The code in the reducers looks like it changes state directly, but Redux Toolkit uses Immer, so the result is still immutable. Changes only happen through actions sent with `dispatch`, so the flow is easy to trace in Redux DevTools.

## 5. Put it together in React

Redux needs a `Provider` at the root of the app. We show the Zustand and Redux versions side by side so they are easy to compare. The code is in the next section, then run `npm run dev`.

## Full code

The `types.ts` file is in Step 1. Here is the Vue project.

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
  { id: 1, name: "Coffee", price: 25000 },
  { id: 2, name: "Tea", price: 15000 },
];
</script>

<template>
  <button v-for="p in products" :key="p.id" @click="cart.add(p)">
    Add {{ p.name }}
  </button>
  <ul>
    <li v-for="item in cart.items" :key="item.id">
      {{ item.name }} x {{ item.qty }}
      <button @click="cart.remove(item.id)">Remove</button>
    </li>
  </ul>
  <p>Total: Rp{{ cart.total.toLocaleString("id-ID") }}</p>
</template>
```

Then the React project.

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
  { id: 1, name: "Coffee", price: 25000 },
  { id: 2, name: "Tea", price: 15000 },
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
          Add {p.name}
        </button>
      ))}
      <ul>
        {items.map((i) => (
          <li key={i.id}>
            {i.name} x {i.qty}{" "}
            <button onClick={() => onRemove(i.id)}>Remove</button>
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

## Comparison

| Aspect | Pinia | Zustand | Redux Toolkit |
| --- | --- | --- | --- |
| Framework | Vue | Mainly React | Mainly React |
| Provider | plugin in `main.ts` | not needed | needed |
| How state changes | directly or through actions | immutable `set` | actions and reducers |
| Amount of code | little | least | more |
| Good for | almost any Vue app | small to medium React apps | large teams with a strict flow |

For Vue the choice is easy because Pinia is the official library. For React, start with Zustand if you want something compact. Pick Redux Toolkit if you need consistent rules, mature DevTools, or RTK Query.

## Common errors

**`getActivePinia() was called but there was no active Pinia`**. The store was called before `app.use(createPinia())`, usually at the top level of a file. Call it inside a component or a function.

**`Maximum update depth exceeded` in Zustand**. The selector creates a new object on every render, for example `useCart((s) => ({ a: s.items }))`. Select values one by one or use `useShallow`.

**`could not find react-redux context value`**. `Provider` does not wrap the app yet.

**Old data makes the app crash**. The shape of the data in `localStorage` has changed. Delete the key through DevTools, or use the `version` and `migrate` options of `persist`.

**The UI does not change in Zustand or Redux**. You mutated the old object outside `set` or outside a reducer. Always go through one of those two.

## Summary

All three libraries solve the same problem, which is one source of data that many components can read. The difference is how strict the rules are for changing that data. As an exercise, try adding a button that decreases the quantity in all three.

Thanks for stopping by, I hope this is useful.

## References

- [Pinia documentation](https://pinia.vuejs.org/)
- [Zustand documentation](https://zustand.docs.pmnd.rs/)
- [Redux Toolkit](https://redux-toolkit.js.org/)
- [Redux with TypeScript](https://redux-toolkit.js.org/tutorials/typescript)
