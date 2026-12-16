---
title: "Tutorial Unit Test dengan Vitest"
description: Menguji fungsi murni, tanggal, dan pemanggilan API tiruan.
date: 2026-12-16
thumbnail: /blog/unit-test-dengan-vitest.webp
---
Di tutorial ini kamu akan menulis unit test dengan Vitest, mulai dari proyek kosong sampai bisa menguji fungsi perhitungan, logika yang bergantung pada tanggal, dan pemanggilan API tanpa server sungguhan.

Unit test adalah kode kecil yang memanggil kodemu dengan masukan tertentu lalu memeriksa hasilnya. Gunanya, kamu bisa mengubah kode dengan tenang karena perilaku lama diperiksa ulang dalam hitungan detik. Mulailah dari logika yang mahal jika salah: uang, tanggal, parser, dan penanganan error.

## Prasyarat

- Node.js 22.12 ke atas atau 24 LTS.
- npm.
- Dasar JavaScript. Contoh memakai TypeScript, tetapi tipenya sederhana.

## Langkah 1: Buat proyek

```bash
mkdir belajar-vitest && cd belajar-vitest
npm init -y
npm pkg set type=module
npm i -D vitest
npm pkg set scripts.test="vitest run" scripts.test:watch="vitest"
mkdir src
```

Perintah ini membuat proyek baru, memakai ES Modules, dan memasang Vitest sebagai dependensi pengembangan. `vitest run` menjalankan test sekali (cocok untuk CI), sedangkan `vitest` memantau file dan menjalankan ulang test yang terkait setiap kamu menyimpan. Vitest langsung memahami TypeScript tanpa konfigurasi tambahan. Jika proyekmu sudah memakai Vite, cukup jalankan `npm i -D vitest`.

## Langkah 2: Test pertama untuk fungsi murni

Buat `src/diskon.ts`:

```ts
export function totalBayar(harga: number, diskon: number): number {
  if (harga < 0 || diskon < 0) {
    throw new RangeError("harga dan diskon tidak boleh negatif");
  }
  const potongan = Math.round((harga * diskon) / 100);
  return Math.max(0, harga - potongan);
}
```

Lalu `src/diskon.test.ts`:

```ts
import { expect, test } from "vitest";
import { totalBayar } from "./diskon";

test("memotong harga sesuai persen", () => {
  expect(totalBayar(100_000, 10)).toBe(90_000);
});
```

Jalankan `npm test`. Vitest otomatis menemukan file yang namanya mengandung `.test.` atau `.spec.`. `test` berisi deskripsi dan fungsi pengujian, sedangkan `expect(...).toBe(...)` adalah pemeriksaannya. Tulis deskripsi sebagai perilaku yang diharapkan, supaya ketika gagal kamu langsung tahu apa yang rusak.

## Langkah 3: Uji banyak kasus sekaligus

Ganti isi `src/diskon.test.ts`:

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

`describe` mengelompokkan test, dan `test.each` menjalankan isi yang sama untuk setiap baris data. Perhatikan kasus pinggirnya: diskon nol, hasil pembulatan, dan diskon di atas 100 persen. Di situlah bug biasanya bersembunyi. Untuk memeriksa error, `expect` harus menerima fungsi (`() => ...`), bukan hasil pemanggilannya.

Gunakan `toBe` untuk angka, string, dan boolean. Untuk objek atau array gunakan `toEqual`, karena `toBe` membandingkan referensi, bukan isi. Untuk bilangan desimal seperti `0.1 + 0.2`, gunakan `toBeCloseTo`.

## Langkah 4: Kendalikan waktu

Buat `src/jatuhTempo.ts`:

```ts
export function sudahLewat(jatuhTempo: string): boolean {
  return new Date() > new Date(`${jatuhTempo}T23:59:59`);
}
```

Test yang bergantung pada jam komputer bisa lolos hari ini dan gagal besok. Buat waktunya tetap di `src/jatuhTempo.test.ts`:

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

`vi` adalah kumpulan alat bantu Vitest. `useFakeTimers` mengganti jam dan timer dengan versi tiruan, lalu `setSystemTime` menentukan "sekarang". `useRealTimers` di `afterEach` memastikan jam asli kembali, bahkan ketika test gagal. Kedua tanggal ditulis tanpa zona waktu sehingga sama-sama dibaca sebagai waktu lokal.

## Langkah 5: Tiru pemanggilan API

Buat `src/produk.ts`:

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

Lalu `src/produk.test.ts`:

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

`vi.fn()` membuat fungsi tiruan yang mencatat setiap pemanggilan, dan `vi.stubGlobal` memasangnya sebagai `fetch`. Tidak ada request yang benar-benar keluar, sehingga test cepat dan hasilnya tetap. Jalur gagal sama pentingnya dengan jalur berhasil, karena jalur itu jarang dicoba secara manual. Selalu tulis `await` di depan `resolves` dan `rejects`.

## Langkah 6: Lihat coverage

```bash
npm i -D @vitest/coverage-v8
```

Buat `vitest.config.ts`:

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

Coverage menunjukkan baris dan cabang mana yang dijalankan oleh test. `include` membuat file yang sama sekali belum disentuh test tetap tampil di laporan. Laporan HTML ada di folder `coverage/`. Angka tinggi tidak menjamin pemeriksaannya benar, jadi pakai laporan ini untuk menemukan cabang yang terlewat, bukan sebagai tujuan.

## Versi final

Struktur proyek:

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

Bagian `scripts` di `package.json`:

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "coverage": "vitest run --coverage"
  }
}
```

Jalankan `npm test`, dan ketiga file test akan lolos.

## Error yang sering muncul

**`No test files found`.** Nama file harus mengandung `.test.` atau `.spec.`, dan berada di dalam proyek tempat perintah dijalankan.

**`ReferenceError: test is not defined`.** Impor `test` dan `expect` dari `vitest`, atau aktifkan `globals: true` di konfigurasi.

**Objek terlihat sama tetapi gagal.** Ganti `toBe` menjadi `toEqual`.

**`Test timed out`.** Ada Promise yang tidak pernah selesai. Jika kode memakai `setTimeout` sementara fake timers aktif, majukan waktunya dengan `await vi.advanceTimersByTimeAsync(1000)`.

**`document is not defined`.** Kodemu butuh DOM. Pasang `jsdom` dengan `npm i -D jsdom`, lalu set `environment: "jsdom"`.

**Test lolos sendirian, gagal saat bersama.** Ada tiruan atau data yang bocor antar test. Pulihkan di `afterEach`.

## Ringkasan

Kamu sudah memasang Vitest, menguji fungsi murni dengan banyak kasus, membekukan waktu, meniru `fetch`, dan membaca coverage. Langkah berikutnya, pilih satu fungsi penting di proyekmu dan tulis test untuk kasus normal, kasus pinggir, dan kasus gagalnya. Setiap menemukan bug, tulis dulu test yang gagal, baru perbaiki.

## Referensi

- [Vitest: Getting Started](https://vitest.dev/guide/)
- [Vitest: Expect API](https://vitest.dev/api/expect)
- [Vitest: Mocking](https://vitest.dev/guide/mocking)
- [Vitest: Vi API](https://vitest.dev/api/vi)
- [Vitest: Coverage](https://vitest.dev/guide/coverage)
- [Vitest: Configuring](https://vitest.dev/config/)
