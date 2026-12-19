---
title: "Unit Test Tutorial with Vitest"
description: Test pure functions, dates, and mocked API calls.
date: 2026-12-16
thumbnail: /blog/unit-test-dengan-vitest.webp
---
In this tutorial you will write unit tests with Vitest, from an empty project up to testing a calculation function, date-dependent logic, and API calls without a real server.

A unit test is a small piece of code that calls your code with certain inputs and checks the result. Its value is that you can change code calmly, because the old behavior is rechecked in seconds. Start with logic that is expensive when wrong, which means money, dates, parsers, and error handling.

## Prerequisites

- Node.js 22.12 or newer, or 24 LTS.
- npm.
- JavaScript basics. The examples use TypeScript, but the types are simple.

## 1. Create the project

```bash
mkdir belajar-vitest && cd belajar-vitest
npm init -y
npm pkg set type=module
npm i -D vitest
npm pkg set scripts.test="vitest run" scripts.test:watch="vitest"
mkdir src
```

These commands create a new project, use ES Modules, and install Vitest as a development dependency. `vitest run` runs the tests once (good for CI), while `vitest` watches files and reruns the related tests every time you save. Vitest understands TypeScript out of the box with no extra configuration. If your project already uses Vite, just run `npm i -D vitest`.

## 2. The first test for a pure function

Create `src/diskon.ts`.

```ts
export function totalBayar(harga: number, diskon: number): number {
  if (harga < 0 || diskon < 0) {
    throw new RangeError("harga dan diskon tidak boleh negatif");
  }
  const potongan = Math.round((harga * diskon) / 100);
  return Math.max(0, harga - potongan);
}
```

Then `src/diskon.test.ts`.

```ts
import { expect, test } from "vitest";
import { totalBayar } from "./diskon";

test("memotong harga sesuai persen", () => {
  expect(totalBayar(100_000, 10)).toBe(90_000);
});
```

Run `npm test`. Vitest automatically finds files whose names contain `.test.` or `.spec.`. `test` takes a description and a test function, while `expect(...).toBe(...)` is the check. Write the description as the expected behavior, so when it fails you know right away what broke.

## 3. Test many cases at once

Replace the content of `src/diskon.test.ts`.

```ts
import { describe, expect, test } from "vitest";
import { totalBayar } from "./diskon";

describe("totalBayar", () => {
  test.each([
    { harga: 100_000, diskon: 0, hasil: 100_000 },
    { harga: 100_000, diskon: 10, hasil: 90_000 },
    { harga: 999, diskon: 50, hasil: 499 },
    { harga: 100_000, diskon: 150, hasil: 0 },
  ])("harga $harga diskon $diskon% menjadi $hasil", ({ harga, diskon, hasil }) => {
    expect(totalBayar(harga, diskon)).toBe(hasil);
  });

  test("menolak angka negatif", () => {
    expect(() => totalBayar(-1, 10)).toThrow(RangeError);
  });
});
```

`describe` groups tests, and `test.each` runs the same body for every data row. Pay attention to the edge cases, which are zero discount, rounding results, and a discount above 100 percent. That is where bugs usually hide. To check for errors, `expect` must receive a function (`() => ...`), not the result of calling it.

Use `toBe` for numbers, strings, and booleans. For objects or arrays use `toEqual`, because `toBe` compares references, not contents. For decimal numbers like `0.1 + 0.2`, use `toBeCloseTo`.

## 4. Control time

Create `src/jatuhTempo.ts`.

```ts
export function sudahLewat(jatuhTempo: string): boolean {
  return new Date() > new Date(`${jatuhTempo}T23:59:59`);
}
```

A test that depends on the computer clock can pass today and fail tomorrow. Make the time fixed in `src/jatuhTempo.test.ts`.

```ts
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sudahLewat } from "./jatuhTempo";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("belum lewat pada hari jatuh tempo", () => {
  vi.setSystemTime(new Date("2026-01-31T10:00:00"));
  expect(sudahLewat("2026-01-31")).toBe(false);
});

test("lewat pada hari berikutnya", () => {
  vi.setSystemTime(new Date("2026-02-01T00:00:00"));
  expect(sudahLewat("2026-01-31")).toBe(true);
});
```

`vi` is Vitest's set of helpers. `useFakeTimers` replaces the clock and timers with fake versions, and `setSystemTime` sets what "now" is. `useRealTimers` in `afterEach` makes sure the real clock comes back, even when a test fails. Both dates are written without a time zone so they are both read as local time.

## 5. Mock an API call

Create `src/produk.ts`.

```ts
export type Produk = { id: number; nama: string };

export async function ambilProduk(baseUrl: string): Promise<Produk[]> {
  const res = await fetch(`${baseUrl}/produk`);
  if (!res.ok) {
    throw new Error(`Gagal mengambil produk (${res.status})`);
  }
  return res.json();
}
```

Then `src/produk.test.ts`.

```ts
import { afterEach, expect, test, vi } from "vitest";
import { ambilProduk } from "./produk";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("mengembalikan daftar produk", async () => {
  const fetchTiruan = vi.fn().mockResolvedValue(Response.json([{ id: 1, nama: "Kopi" }]));
  vi.stubGlobal("fetch", fetchTiruan);

  await expect(ambilProduk("https://api.example.com")).resolves.toEqual([
    { id: 1, nama: "Kopi" },
  ]);
  expect(fetchTiruan).toHaveBeenCalledWith("https://api.example.com/produk");
});

test("melempar error saat server gagal", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

  await expect(ambilProduk("https://api.example.com")).rejects.toThrow("500");
});
```

`vi.fn()` creates a mock function that records every call, and `vi.stubGlobal` installs it as `fetch`. No request actually goes out, so the test is fast and the result is stable. The failure path matters as much as the success path, because it is rarely tried by hand. Always write `await` in front of `resolves` and `rejects`.

## 6. Check coverage

```bash
npm i -D @vitest/coverage-v8
```

Create `vitest.config.ts`.

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    coverage: {
      include: ["src/**/*.ts"],
      reporter: ["text", "html"],
    },
  },
});
```

```bash
npx vitest run --coverage
```

Coverage shows which lines and branches were run by the tests. `include` makes files that no test has touched at all still show up in the report. The HTML report is in the `coverage/` folder. A high number does not guarantee the checks are correct, so use this report to find missed branches, not as a goal.

## Final version

The project structure.

```text
belajar-vitest/
  src/
    diskon.ts
    diskon.test.ts
    jatuhTempo.ts
    jatuhTempo.test.ts
    produk.ts
    produk.test.ts
  vitest.config.ts
  package.json
```

The `scripts` section in `package.json`.

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "coverage": "vitest run --coverage"
  }
}
```

Run `npm test`, and all three test files will pass.

## Common errors

**`No test files found`.** The file name must contain `.test.` or `.spec.`, and it must be inside the project where the command is run.

**`ReferenceError: test is not defined`.** Import `test` and `expect` from `vitest`, or enable `globals: true` in the config.

**Objects look the same but the test fails.** Change `toBe` to `toEqual`.

**`Test timed out`.** A Promise never finishes. If the code uses `setTimeout` while fake timers are active, advance the time with `await vi.advanceTimersByTimeAsync(1000)`.

**`document is not defined`.** Your code needs a DOM. Install `jsdom` with `npm i -D jsdom`, then set `environment: "jsdom"`.

**The test passes alone but fails together with others.** A mock or some data leaks between tests. Restore it in `afterEach`.

## Summary

You have installed Vitest, tested a pure function with many cases, frozen time, mocked `fetch`, and read coverage. For the next step, pick one important function in your project and write tests for its normal case, edge cases, and failure cases. Every time you find a bug, write the failing test first, then fix it.

## References

- [Vitest, Getting Started](https://vitest.dev/guide/)
- [Vitest, Expect API](https://vitest.dev/api/expect)
- [Vitest, Mocking](https://vitest.dev/guide/mocking)
- [Vitest, Vi API](https://vitest.dev/api/vi)
- [Vitest, Coverage](https://vitest.dev/guide/coverage)
- [Vitest, Configuring](https://vitest.dev/config/)
