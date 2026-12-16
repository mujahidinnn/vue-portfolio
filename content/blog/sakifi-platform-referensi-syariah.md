---
title: "Sakifi: Membangun Platform Referensi Keuangan Syariah dengan React"
description: Struktur Sakifi, mulai dari model data bertipe untuk artikel dan sitasi, pencarian di sisi klien, kalkulator, sampai generator dokumen yang bisa dicetak.
date: 2026-12-03
thumbnail: /blog/sakifi-platform-referensi-syariah.webp
---

Sakifi adalah platform referensi keuangan syariah: artikel edukasi, panduan transaksi, kalkulator zakat dan faraidh, serta generator dokumen akad. Aplikasinya single-page app dengan React, TypeScript, Vite, React Router, dan Tailwind CSS. Kontennya disimpan sebagai data TypeScript di folder `src/mocks`.

Tulisan ini hanya membahas sisi teknis, termasuk apa yang dihitung oleh kodenya. Ini bukan penjelasan hukum.

## 1. Konten sebagai data bertipe

Karena konten tinggal di repo, tipe TypeScript berperan sebagai skema. Sitasi punya bentuk sendiri dan dipakai ulang oleh artikel, transaksi, dan template akad:

```ts
export type CitationType = "quran" | "hadith" | "fatwa" | "ijma";

export interface ShariaCitation {
  id: string;
  type: CitationType;
  arabicText: string;
  transliteration?: string;
  translation: string;
  source: string;
  narrator?: string; // for hadith
  scholar?: string; // for fatwa
}
```

Komponen `ShariaCitation` memetakan `type` ke label, ikon, dan warna lewat `Record<CitationType, ...>`. Kalau suatu saat jenis sitasi baru ditambahkan ke union, TypeScript akan menagih konfigurasinya. Pola yang sama dipakai untuk status di panduan transaksi (`halal`, `haram`, `syubhat`, `makruh`), yang ditampilkan sebagai kartu yang bisa difilter dan dibuka.

## 2. Pencarian dan rendering artikel

Router-nya kecil: satu layout dengan halaman beranda, artikel, detail artikel (`articles/:slug`), transaksi, kalkulator, dan kontrak. Pencarian artikel cukup dengan `filter` di klien, mencocokkan bab, judul, ringkasan, dan tag:

```ts
const filtered = MOCK_ARTICLES.filter((a) => {
  const matchChapter = activeChapter === "all" || a.chapter === activeChapter;
  const matchSearch =
    !search ||
    a.title.toLowerCase().includes(search.toLowerCase()) ||
    a.summary.toLowerCase().includes(search.toLowerCase()) ||
    a.tags.some((t) => t.toLowerCase().includes(search.toLowerCase()));
  return matchChapter && matchSearch;
});
```

Isi artikel tidak memakai parser Markdown. Ada fungsi `renderContent` yang memecah teks per baris kosong, lalu menebak jenis bloknya: diawali angka atau tanda `-` menjadi list, paragraf pendek yang diawali huruf kapital atau diakhiri titik dua menjadi subjudul, sisanya paragraf biasa dengan dukungan `**tebal**`. Sederhana, tetapi penulis konten harus tahu aturan tebakannya.

Artikel terkait dipilih dari artikel yang satu bab atau berbagi minimal satu tag, dibatasi tiga.

## 3. Kalkulator

Halaman kalkulator punya tiga tab. Zakat Mal berbentuk wizard tiga langkah: isi harta, isi hutang, lihat hasil. Semua input disimpan sebagai string, lalu di-parse saat dihitung dengan fallback nol. Nilai turunan tidak disimpan di state, cukup dihitung ulang setiap render:

```ts
const netAssets = totalAssets - totalDebts;
const isEligible = netAssets >= nisabGold;
const zakatAmount = isEligible ? netAssets * 0.025 : 0;
```

`nisabGold` adalah 85 dikali harga emas per gram. Harga emas diisi pengguna, dengan nilai awal Rp1.100.000. Perak dinilai dengan harga emas dibagi 88. Kalau hasilnya di bawah nisab, UI menampilkan progress bar persentase terhadap nisab.

Tab Zakat Profesi mengurangi penghasilan bulanan dengan pengeluaran, mengalikannya 12, membandingkannya dengan nisab yang sama, lalu mengambil 2,5%.

Tab Faraidh menghitung harta dikurangi hutang, memberi pecahan tetap untuk pasangan, ibu, dan ayah, lalu membagi sisanya ke anak dengan bobot 2 untuk anak laki-laki dan 1 untuk anak perempuan:

```ts
if (sons > 0 || daughters > 0) {
  const maleUnits = sons * 2 + daughters;
  const perUnit = remaining / maleUnits;
  // ...
}
```

Cakupannya terbatas pada ahli waris di form tersebut, dan kalau tidak ada anak, sisa harta tidak muncul sebagai baris di tabel. Halamannya sendiri menyatakan bahwa hasil bersifat estimasi dan menyarankan konsultasi untuk kasus kompleks.

## 4. Generator dokumen dari definisi field

Setiap template akad (Mudharabah, Murabahah, Musyarakah, Ijarah, Wakalah) adalah objek berisi daftar field dan dasar hukum:

```ts
export interface ContractField {
  id: string;
  label: string;
  placeholder: string;
  type: "text" | "number" | "date" | "select" | "textarea" | "percentage";
  required: boolean;
  options?: string[];
  hint?: string;
}
```

Satu komponen `FormField` merender input sesuai `type`, dan nilainya disimpan dalam `Record<string, string>`. Pratinjau dokumen membaca state yang sama, jadi berubah seiring pengguna mengetik. Progress bar di atas form menghitung berapa kolom yang sudah terisi, termasuk berapa yang wajib. Mengganti template mengosongkan nilai supaya isian dari akad sebelumnya tidak terbawa.

## 5. Cetak tanpa library PDF

Tombol Cetak hanya memanggil `window.print()`. Pekerjaan sebenarnya ada di CSS: navigasi, footer, dan form diberi `print:hidden`, lalu area dokumen dilepas dari batas scroll:

```css
.print-scroll-parent {
  max-height: none !important;
  overflow: visible !important;
  padding: 0 !important;
}

@page {
  size: portrait;
  margin: 0 !important;
}
```

Tanpa membuka `max-height`, area pratinjau yang bisa di-scroll berisiko terpotong saat dicetak. Margin `@page` nol dipakai untuk menekan header dan footer otomatis browser, dan jarak kertas digantikan `padding: 20mm` pada dokumennya.

## Pelajaran

- Untuk konten yang hidup di repo, tipe TypeScript sudah menjadi skema yang berguna.
- Nilai yang bisa diturunkan dari input tidak perlu disimpan di state.
- Form yang digerakkan definisi field membuat penambahan template sebagian besar berupa penambahan data.
- Renderer teks buatan sendiri itu ringan, tetapi aturan tebakannya adalah batasan yang harus diingat.
- Kalkulator harus jujur soal cakupannya: tampilkan rincian angka dan sebutkan bahwa hasilnya estimasi.
- `window.print()` ditambah CSS cetak bisa cukup untuk kebutuhan dokumen sederhana.

## Baca juga

- [Mojepict: olah gambar di browser](/blog/mojepict-olah-gambar-di-browser)
- [Peta keahlian dan proyek](/blog/peta-keahlian-dan-proyek)
