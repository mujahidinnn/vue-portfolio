---
title: "Dari Figma ke Kode dengan Tailwind CSS"
description: Cara membaca desain di Figma lalu menerjemahkannya menjadi halaman responsif dengan Tailwind CSS v4, dari token warna sampai state tombol
date: 2026-12-16
thumbnail: /blog/figma-ke-kode-tailwind.webp
---

Menerjemahkan desain Figma menjadi kode sering terasa seperti menebak: jaraknya berapa, warnanya yang mana, di layar kecil jadi bagaimana. Hasilnya mirip, tetapi ada saja yang meleset.

Kuncinya adalah membaca desain secara sistematis. Di tutorial ini kita akan membuat desain kartu kelas sederhana di Figma, lalu mengubahnya menjadi halaman dengan Tailwind CSS v4, satu keputusan desain demi satu.

## Tujuan

- membaca ukuran, jarak, warna, dan tipografi dari Figma
- mengubah nilai desain menjadi design token di Tailwind
- menerjemahkan auto layout menjadi flexbox
- membuat tampilan responsif dengan state hover dan fokus

## Persiapan

- akun Figma (paket gratis cukup untuk latihan ini)
- Node.js 20.19 ke atas atau 22.12 ke atas
- editor kode, disarankan dengan ekstensi Tailwind CSS IntelliSense
- dasar HTML dan CSS

## Step 1: Buat desain di Figma

Kalau kamu sudah punya desain dari desainer, langsung lompat ke Step 2. Untuk latihan, buat file baru dan susun ini:

1. Tekan `F`, buat frame selebar 360 untuk kartu. Beri nama `Kartu Kelas`.
2. Tekan `Shift + A` untuk mengaktifkan auto layout arah vertikal.
3. Tambahkan gambar sampul dengan rasio 16:9.
4. Di bawahnya, buat frame auto layout vertikal dengan padding 24 dan gap 12.
5. Isi dengan label "Pemula", judul, deskripsi, lalu baris berisi harga dan tombol "Daftar".

Pakai nilai berikut supaya hasilnya konsisten:

| Elemen | Nilai |
| --- | --- |
| Radius kartu | 16 |
| Warna utama | #2563EB |
| Warna utama saat hover | #1D4ED8 |
| Teks judul | #0F172A, Inter Bold 20, line height 28 |
| Teks deskripsi | #475569, Inter Regular 14, line height 24 |
| Latar halaman | #F1F5F9 |
| Padding tombol | 16 horizontal, 8 vertikal |

## Step 2: Baca desainnya

Sebelum menulis kode, klik setiap layer dan perhatikan panel kanan. Kalau kamu punya akses Dev Mode, informasinya lebih lengkap, tetapi panel desain biasa sudah cukup untuk kebutuhan kita.

Catat empat hal:

- **Warna** yang berulang
- **Tipografi**: font, ukuran, ketebalan, line height
- **Jarak**: padding dan gap dari auto layout
- **Perilaku ukuran**: apakah sebuah elemen Hug, Fill, atau Fixed

Tahan tombol `Alt` (atau `Option` di Mac) sambil mengarahkan kursor ke elemen lain untuk melihat jarak di antara keduanya.

Perilaku ukuran paling sering dilewatkan. **Hug** berarti mengikuti isi, padanannya adalah perilaku default elemen. **Fill** berarti mengisi ruang tersisa, padanannya `w-full` atau `flex-1`. **Fixed** berarti ukurannya tetap, tetapi di web hati-hati memakainya. Kartu selebar 360 lebih baik dibiarkan mengikuti kolom grid, supaya tidak meluber di layar sempit.

## Step 3: Pasang Tailwind CSS v4

```bash
mkdir kartu-kelas
cd kartu-kelas
npm init -y
npm pkg set type=module scripts.dev=vite scripts.build="vite build"
npm install -D vite tailwindcss @tailwindcss/vite
mkdir src
```

Buat `vite.config.js`:

```js
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
});
```

Di Tailwind v4 kamu tidak perlu lagi `tailwind.config.js` maupun konfigurasi PostCSS untuk kasus seperti ini. Cukup plugin Vite dan satu baris `@import 'tailwindcss'` di CSS. Tailwind akan memindai file proyek dan hanya menghasilkan class yang benar-benar dipakai.

## Step 4: Pindahkan warna dan font menjadi token

Buat `src/style.css`:

```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');
@import 'tailwindcss';

@theme {
  --font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif;
  --color-utama: #2563eb;
  --color-utama-gelap: #1d4ed8;
  --color-tinta: #0f172a;
  --color-redup: #475569;
  --color-latar: #f1f5f9;
  --radius-kartu: 1rem;
  --shadow-kartu: 0 8px 24px rgb(15 23 42 / 0.08);
}
```

Setiap variabel di dalam `@theme` otomatis menghasilkan utility. `--color-utama` memberi kamu `bg-utama`, `text-utama`, dan `outline-utama`. `--radius-kartu` menjadi `rounded-kartu`, dan `--shadow-kartu` menjadi `shadow-kartu`.

Beri nama token berdasarkan perannya, bukan nilainya. Kalau besok warna utama berubah menjadi hijau, kamu cukup mengubah satu baris, dan nama `utama` tetap masuk akal. Kalau desainer memakai Variables atau Styles di Figma, samakan namanya supaya kalian bicara dengan bahasa yang sama.

## Step 5: Pahami skala jarak

Di Tailwind, satu unit jarak sama dengan `0.25rem`, atau 4px pada pengaturan browser default. Jadi nilai dari Figma tinggal dibagi empat:

| Figma | Tailwind |
| --- | --- |
| padding 24 | `p-6` |
| gap 12 | `gap-3` |
| padding tombol 16 x 8 | `px-4 py-2` |
| teks 14 | `text-sm` |
| teks 20 | `text-xl` |
| radius 8 | `rounded-lg` |
| line height 24 | `leading-6` |

Kalau ada nilai aneh seperti 23 atau 13, tanyakan dulu ke desainer. Sering kali itu hanya pergeseran tidak sengaja. Sintaks `p-[23px]` tersedia, tetapi pakai hanya kalau nilainya memang disengaja.

## Step 6: Terjemahkan auto layout

Aturan padanannya sederhana:

| Figma | CSS / Tailwind |
| --- | --- |
| Auto layout vertikal | `flex flex-col` |
| Auto layout horizontal | `flex` |
| Gap | `gap-*` |
| Padding | `p-*`, `px-*`, `py-*` |
| Jarak otomatis antar item | `justify-between` |
| Rata tengah | `items-center` |

Jadi badan kartu menjadi:

```html
<div class="flex flex-1 flex-col gap-3 p-6">
```

Label "Pemula" bersifat Hug. Di dalam flex kolom, anak akan melebar secara default, maka kita tambahkan `self-start` supaya lebarnya mengikuti teks. Baris harga memakai `mt-auto` agar selalu menempel di bawah, sehingga beberapa kartu dengan panjang deskripsi berbeda tetap sejajar.

## Step 7: Gambar dan tipografi

```html
<img
  src="https://picsum.photos/seed/kelas/640/360"
  alt="Sampul kelas desain antarmuka"
  width="640"
  height="360"
  class="aspect-video w-full object-cover"
/>
```

`aspect-video` menjaga rasio 16:9, dan `object-cover` memotong gambar tanpa membuatnya gepeng. Atribut `width` dan `height` membantu browser menyiapkan ruang sehingga layout tidak meloncat saat gambar selesai dimuat. Kita ambil gambar dua kali lebar desain agar tetap tajam di layar beresolusi tinggi.

Gunakan tag sesuai maknanya: `article` untuk kartu, `h2` untuk judul, dan `a` untuk tombol yang membawa pengguna ke halaman lain.

## Step 8: State dan responsif

Desain statis jarang menunjukkan semua keadaan. Tanyakan atau tentukan sendiri hover, fokus, dan disabled. Untuk tombol kita:

```html
class="rounded-lg bg-utama px-4 py-2 text-sm font-semibold text-white transition-colors
       hover:bg-utama-gelap focus-visible:outline-2 focus-visible:outline-offset-2
       focus-visible:outline-utama"
```

`focus-visible` memberi garis fokus untuk pengguna keyboard tanpa mengganggu pengguna mouse.

Untuk responsif, Tailwind memakai pendekatan mobile first. Class tanpa prefix berlaku di semua ukuran, sedangkan prefix berlaku dari lebar tertentu ke atas:

```html
<main class="mx-auto grid max-w-5xl gap-6 md:grid-cols-2 lg:grid-cols-3">
```

Satu kolom di ponsel, dua kolom mulai 768px, dan tiga kolom mulai 1024px.

## Step 9: Bandingkan hasilnya

Jalankan `npm run dev`, buka alamat yang muncul, lalu gandakan blok `article` tiga kali. Ekspor frame dari Figma sebagai PNG dan letakkan berdampingan dengan browser. Gunakan mode responsif di DevTools pada lebar 360px. Periksa berurutan: jarak, tipografi, warna, baru detail bayangan.

## Kode Lengkap

`vite.config.js` dan `src/style.css` sama dengan yang ada di Step 3 dan Step 4. Berikut `index.html`:

```html
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Kartu Kelas</title>
  <link rel="stylesheet" href="/src/style.css" />
</head>
<body class="min-h-screen bg-latar p-4 font-sans text-tinta md:p-10">
  <main class="mx-auto grid max-w-5xl gap-6 md:grid-cols-2 lg:grid-cols-3">
    <article class="flex flex-col overflow-hidden rounded-kartu bg-white shadow-kartu">
      <img
        src="https://picsum.photos/seed/kelas/640/360"
        alt="Sampul kelas desain antarmuka"
        width="640"
        height="360"
        class="aspect-video w-full object-cover"
      />
      <div class="flex flex-1 flex-col gap-3 p-6">
        <span class="self-start rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-utama">
          Pemula
        </span>
        <h2 class="text-xl font-bold leading-7">Dasar Desain Antarmuka</h2>
        <p class="text-sm leading-6 text-redup">
          Pelajari layout, warna, dan tipografi lewat latihan singkat setiap minggu.
        </p>
        <div class="mt-auto flex items-center justify-between pt-3">
          <p class="text-lg font-bold">Rp150.000</p>
          <a
            href="#"
            class="rounded-lg bg-utama px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-utama-gelap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-utama"
          >
            Daftar
          </a>
        </div>
      </div>
    </article>
  </main>
</body>
</html>
```

## Error yang Sering Muncul

**Class Tailwind tidak berpengaruh sama sekali**
Pastikan `style.css` terhubung di HTML dan plugin `tailwindcss()` terdaftar di `vite.config.js`.

**Mengikuti tutorial lama lalu `npx tailwindcss init` gagal**
Perintah itu milik v3. Di v4 konfigurasi tema ditulis di CSS dengan `@theme`.

**Class dinamis tidak muncul**
Tailwind membaca file sebagai teks, jadi `bg-${warna}-500` tidak terdeteksi. Tulis nama class secara utuh.

**Font terlihat berbeda dari Figma**
Font belum dimuat atau ketebalannya tidak tersedia. Cek tab Network dan pastikan weight 400, 600, serta 700 ikut diminta. Baris `@import url(...)` untuk font harus berada paling atas.

**Ukuran meleset sedikit**
Periksa line height. Figma dan browser memakai nilai yang kamu berikan, jadi jangan mengandalkan default.

## Rangkuman

Alurnya adalah baca, jadikan token, susun layout, lalu lengkapi state dan responsif. Desain memberi tahu tampilan di satu ukuran, sedangkan tugas kita sebagai developer adalah membuatnya tetap nyaman di semua ukuran dan bisa dipakai semua orang.

Selamat mencoba, semoga bermanfaat.

## Referensi

- [Instalasi Tailwind CSS dengan Vite](https://tailwindcss.com/docs/installation/using-vite)
- [Theme variables](https://tailwindcss.com/docs/theme)
- [Responsive design](https://tailwindcss.com/docs/responsive-design)
- [Figma Help Center](https://help.figma.com/)
- [Panduan Vite](https://vite.dev/guide/)
