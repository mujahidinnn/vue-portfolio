---
title: "Tutorial Dark Mode dengan Tailwind CSS v4 Tanpa Kedip"
description: Class dark, mengikuti pengaturan sistem, menyimpan pilihan, dan mencegah kilatan tema terang.
date: 2026-12-16
thumbnail: /blog/dark-mode-tailwind-tanpa-kedip.webp
---

Di tutorial ini kamu akan membuat tombol tema dengan tiga pilihan. **Terang**, **Gelap**, dan **Sistem**. Pilihan pengguna tersimpan, tetap berlaku setelah halaman dimuat ulang, ikut berubah saat tema sistem operasi berubah, dan halaman tidak berkedip putih ketika dibuka dalam mode gelap.

Kedip itu terjadi karena urutan kerja browser. Jika HTML sudah digambar dengan warna terang, lalu JavaScript baru menambahkan tema gelap sesaat kemudian, mata menangkap kilatan putih di antaranya. Solusinya adalah menentukan tema sebelum piksel pertama digambar.

## Prasyarat

- Node.js versi LTS terbaru dan npm.
- Dasar HTML, CSS, dan TypeScript.
- Pernah memakai utility class Tailwind.

Contoh di sini memakai Vite tanpa framework UI supaya fokusnya pada tema. Teknik yang sama berlaku di React, Vue, atau Svelte.

## 1. Siapkan proyek

```bash
npm create vite@latest dark-demo -- --template vanilla-ts
cd dark-demo
npm install
npm install tailwindcss @tailwindcss/vite
```

Tailwind CSS v4 menyediakan plugin resmi untuk Vite, jadi kamu tidak perlu `tailwind.config.js` maupun konfigurasi PostCSS. Daftarkan plugin tersebut di `vite.config.ts`.

```ts
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
});
```

## 2. Aktifkan varian dark berbasis class

Secara bawaan, varian `dark:` di Tailwind v4 mengikuti media query `prefers-color-scheme`. Itu cukup jika situsmu hanya meniru tema sistem. Karena kita ingin tombol, varian tersebut perlu bergantung pada class `dark` di elemen `<html>`. Ganti isi `src/style.css`.

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));
```

`@custom-variant` mendefinisikan ulang arti `dark:`. Selector-nya cocok dengan elemen ber-class `dark` beserta semua turunannya. Pembungkus `:where()` membuat spesifisitasnya nol, sehingga utility gelap tidak sulit ditimpa.

## 3. Definisikan warna lewat variabel

Menulis `bg-white dark:bg-neutral-900` di setiap komponen cepat melelahkan dan mudah terlewat. Lebih rapi jika warna diberi nama sesuai perannya, lalu nilainya saja yang berganti. Tambahkan di bawah baris sebelumnya.

```css
@theme {
  --color-latar: #ffffff;
  --color-teks: #1c1b19;
  --color-garis: #d8d3c8;
}

:root {
  color-scheme: light;
}

.dark {
  color-scheme: dark;
  --color-latar: #171614;
  --color-teks: #f1ede6;
  --color-garis: #3a3732;
}
```

Variabel di dalam `@theme` otomatis menghasilkan utility seperti `bg-latar`, `text-teks`, dan `border-garis`. Utility itu membaca nilai lewat `var()`, jadi saat `.dark` menimpa variabelnya, seluruh komponen berubah warna tanpa satu pun `dark:`. Properti `color-scheme` memberi tahu browser agar scrollbar, input, dan dropdown bawaan ikut gelap.

## 4. Terapkan tema sebelum halaman digambar

Ini langkah yang menghilangkan kedip. Taruh skrip biasa di dalam `<head>` pada `index.html`.

```html
<script>
  (function () {
    var tema = null;
    try {
      tema = localStorage.getItem("tema");
    } catch (e) {}
    var gelap =
      tema === "dark" ||
      (tema !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", gelap);
  })();
</script>
```

Skrip inline tanpa `type="module"` dijalankan langsung saat parser menemukannya, sebelum `<body>` digambar. Skrip module selalu ditunda, sehingga logika ini tidak boleh dipindah ke `main.ts`. Pembungkus `try` diperlukan karena akses `localStorage` bisa melempar error jika penyimpanan diblokir browser.

Perhatikan aturannya. Nilai `dark` dan `light` berarti pilihan eksplisit. Tidak ada nilai berarti ikuti sistem.

## 5. Buat logika tema

Buat file `src/tema.ts`.

```ts
export type Tema = "light" | "dark" | "system";

const KUNCI = "tema";
const media = window.matchMedia("(prefers-color-scheme: dark)");

export function bacaTema(): Tema {
  try {
    const nilai = localStorage.getItem(KUNCI);
    if (nilai === "light" || nilai === "dark") return nilai;
  } catch {}
  return "system";
}

function terapkan(tema: Tema) {
  const gelap = tema === "dark" || (tema === "system" && media.matches);
  document.documentElement.classList.toggle("dark", gelap);
}

export function pilihTema(tema: Tema) {
  try {
    if (tema === "system") localStorage.removeItem(KUNCI);
    else localStorage.setItem(KUNCI, tema);
  } catch {}
  terapkan(tema);
}

export function pantauTema() {
  media.addEventListener("change", () => terapkan(bacaTema()));
  window.addEventListener("storage", (event) => {
    if (event.key === KUNCI || event.key === null) terapkan(bacaTema());
  });
}
```

`bacaTema` hanya menerima nilai yang dikenal, sehingga isi penyimpanan yang rusak dianggap "sistem". `pilihTema` menghapus kunci saat pengguna kembali ke sistem. `pantauTema` menangani dua perubahan dari luar. Tema sistem operasi berganti, dan pengguna mengganti tema di tab lain. Event `storage` memang hanya terkirim ke tab selain yang menulis.

## 6. Pasang antarmuka

Kita pakai tiga radio button. Elemen bawaan ini sudah bisa dioperasikan dengan keyboard dan dibaca pembaca layar. Berikut versi lengkap `index.html`.

```html
<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Dark Mode Tanpa Kedip</title>
    <script>
      (function () {
        var tema = null;
        try {
          tema = localStorage.getItem("tema");
        } catch (e) {}
        var gelap =
          tema === "dark" ||
          (tema !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.classList.toggle("dark", gelap);
      })();
    </script>
  </head>
  <body class="bg-latar text-teks min-h-screen p-8">
    <main class="mx-auto max-w-md space-y-6">
      <h1 class="text-2xl font-bold">Pengaturan Tampilan</h1>
      <fieldset class="border-garis flex gap-4 rounded border p-4">
        <legend class="px-1">Tema</legend>
        <label><input type="radio" name="tema" value="light" /> Terang</label>
        <label><input type="radio" name="tema" value="dark" /> Gelap</label>
        <label><input type="radio" name="tema" value="system" /> Sistem</label>
      </fieldset>
      <p class="dark:italic">Teks ini miring hanya pada mode gelap.</p>
    </main>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

Lalu ganti isi `src/main.ts`.

```ts
import "./style.css";
import { bacaTema, pantauTema, pilihTema, type Tema } from "./tema";

const pilihan = document.querySelectorAll<HTMLInputElement>('input[name="tema"]');

function tandaiPilihan() {
  const aktif = bacaTema();
  pilihan.forEach((input) => (input.checked = input.value === aktif));
}

pilihan.forEach((input) =>
  input.addEventListener("change", () => pilihTema(input.value as Tema)),
);

pantauTema();
window.addEventListener("storage", tandaiPilihan);
tandaiPilihan();
```

`tandaiPilihan` menyamakan radio button dengan pilihan tersimpan, baik saat halaman dibuka maupun saat tab lain mengubahnya. Paragraf ber-class `dark:italic` hanya untuk membuktikan bahwa varian dari langkah 2 bekerja.

## 7. Uji hasilnya

```bash
npm run build
npm run preview
```

Uji kedip pada hasil build. Di dev server, Vite menyuntikkan CSS lewat JavaScript sehingga halaman bisa tampil polos sesaat, sedangkan hasil build memuat CSS lewat `<link>` di `<head>`.

Periksa daftar berikut, yaitu pilih Gelap lalu muat ulang, pilih Sistem lalu ganti tema di sistem operasi, buka dua tab, dan coba perlambat jaringan di DevTools.

## Error yang sering muncul

**Class `dark:` tidak berpengaruh saat tombol ditekan.** Baris `@custom-variant` belum ada atau berada di file CSS yang tidak diimpor. Tanpa baris itu, `dark:` tetap mengikuti sistem.

**Masih berkedip putih.** Skrip tema berada di akhir `<body>`, memakai `type="module"`, atau diberi `defer`. Kembalikan menjadi skrip inline biasa di `<head>`.

**Skrip inline diblokir.** Jika situsmu memakai Content Security Policy, izinkan skrip tersebut dengan hash `sha256-...` atau nonce. Hindari membuka `unsafe-inline` hanya untuk ini.

**Peringatan hydration mismatch di Next.js.** Skrip mengubah class `<html>` sebelum React mengambil alih. Tambahkan `suppressHydrationWarning` pada elemen `<html>`.

**Semua elemen beranimasi saat halaman dibuka.** Kamu memasang `transition` pada semua elemen. Batasi transisi ke komponen yang memang membutuhkannya.

## Rangkuman

Dark mode yang rapi terdiri dari empat bagian, yaitu varian `dark` berbasis class, warna yang dinamai menurut perannya, skrip kecil di `<head>` yang menentukan tema sebelum halaman digambar, dan modul yang menyimpan pilihan serta mengikuti perubahan sistem. Saat menambah warna baru, cukup daftarkan di `@theme` dan beri nilai gelapnya di `.dark`.

## Referensi

- [Tailwind CSS, Dark mode](https://tailwindcss.com/docs/dark-mode)
- [Tailwind CSS, Theme variables](https://tailwindcss.com/docs/theme)
- [Tailwind CSS, Installation dengan Vite](https://tailwindcss.com/docs/installation/using-vite)
- [MDN, prefers-color-scheme](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-color-scheme)
- [MDN, color-scheme](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme)
