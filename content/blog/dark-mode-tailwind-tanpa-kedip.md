---
title: "Tutorial Dark Mode dengan Tailwind CSS v4 Tanpa Kedip"
description: Class dark, mengikuti pengaturan sistem, menyimpan pilihan, dan mencegah kilatan tema terang.
date: 2026-12-16
thumbnail: /blog/dark-mode-tailwind-tanpa-kedip.webp
draft: true
---

## 1. Varian berbasis class

Tailwind v4 secara bawaan mengikuti pengaturan sistem. Agar bisa ditombol, definisikan variannya:

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));
```

## 2. Terapkan sebelum halaman digambar

Taruh skrip ini langsung di `<head>`:

```html
<script>
  let tema;
  try { tema = localStorage.getItem("tema"); } catch {}
  const gelap = tema ? tema === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", gelap);
</script>
```

Jika tema baru dipasang setelah JavaScript aplikasi berjalan, pengunjung melihat kilatan putih.

## 3. Tombol

```ts
export function gantiTema() {
  const gelap = document.documentElement.classList.toggle("dark");
  try { localStorage.setItem("tema", gelap ? "dark" : "light"); } catch {}
}
```

## 4. Warna lewat variabel

```css
@theme {
  --color-latar: #ffffff;
  --color-teks: #1c1b19;
}
.dark {
  --color-latar: #171614;
  --color-teks: #f1ede6;
}
```

Komponen cukup memakai `bg-latar text-teks` tanpa mengulang kelas `dark:`. Tambahkan juga `color-scheme: dark` pada `.dark` agar scrollbar dan form bawaan ikut gelap.
