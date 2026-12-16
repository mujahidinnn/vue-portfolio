---
title: "Tutorial Unit Test dengan Vitest"
description: Menguji fungsi murni, tanggal, dan pemanggilan API tiruan.
date: 2026-12-16
thumbnail: /blog/unit-test-dengan-vitest.webp
draft: true
---

Mulailah dari logika yang mahal jika salah: perhitungan uang, tanggal, dan parser.

```bash
npm i -D vitest
```

```json
{ "scripts": { "test": "vitest run" } }
```

## 1. Fungsi murni

```ts
// diskon.ts
export const totalBayar = (harga: number, diskon: number) =>
  Math.max(0, harga - Math.round((harga * diskon) / 100));
```

```ts
// diskon.test.ts
import { expect, test } from "vitest";
import { totalBayar } from "./diskon";

test("memotong sesuai persen", () => {
  expect(totalBayar(100_000, 10)).toBe(90_000);
});

test("tidak pernah negatif", () => {
  expect(totalBayar(100_000, 150)).toBe(0);
});
```

## 2. Waktu yang bisa diatur

```ts
vi.useFakeTimers();
vi.setSystemTime(new Date("2026-01-31T10:00:00"));
// jalankan kode yang bergantung pada "hari ini"
vi.useRealTimers();
```

## 3. Request tiruan

```ts
vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
await expect(ambilProduk()).rejects.toThrow();
vi.unstubAllGlobals();
```

`vi` diimpor dari `vitest`. Uji juga jalur gagal, bukan hanya jalur berhasil.
