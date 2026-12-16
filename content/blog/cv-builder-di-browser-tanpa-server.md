---
title: "CV Builder di Browser Tanpa Server: State, Template, dan Export PDF"
description: Cara VISTEE menyimpan data CV di localStorage, merender banyak template dari satu sumber data, memotong foto, dan membuat PDF lewat window.print().
date: 2026-12-03
thumbnail: /blog/cv-builder-di-browser-tanpa-server.webp
---

VISTEE adalah CV builder yang saya buat dengan React: isi data diri, pengalaman, pendidikan, skill, dan bahasa, lalu lihat pratinjau A4-nya berubah langsung di sebelah form. Tidak ada akun dan tidak ada backend untuk data CV. Nama, kontak, dan riwayat kerja diolah dan disimpan di browser.

Konsekuensinya, hal-hal yang biasanya dibereskan server (penyimpanan, migrasi data, pengolahan foto, pembuatan PDF) harus punya jawaban di sisi client. Begini bentuknya di kode.

## 1. Satu store Zustand, disimpan ke localStorage

Seluruh isi CV ada di satu objek `cvData` di dalam store Zustand. Setiap form hanya memanggil action seperti `updatePersonalInfo` atau `updateExperience`, dan kanvas pratinjau berlangganan ke objek yang sama. Penyimpanannya memakai middleware `persist`:

```ts
{
  name: "vistee-cv-data",
  partialize: (state) => ({ cvData: state.cvData }),
  // ...merge
}
```

`partialize` memastikan yang ditulis ke localStorage hanya `cvData`. State navigasi seperti `activeSection` tidak ikut, jadi tab yang sedang terbuka tidak diperlakukan sebagai bagian dari dokumen. Preferensi bahasa UI (Indonesia atau Inggris) disimpan terpisah di key sendiri, dengan fallback ke `navigator.language` kalau belum pernah dipilih.

Update-nya ditulis immutable dengan spread biasa:

```ts
updateExperience: (id, data) =>
  set((s) => ({
    cvData: {
      ...s.cvData,
      experiences: s.cvData.experiences.map((e) =>
        e.id === id ? { ...e, ...data } : e,
      ),
    },
  })),
```

Item baru mendapat id dari `crypto.randomUUID()`, tanpa library tambahan.

## 2. Data lama di browser pengguna tetap harus terbaca

Tanpa server, tidak ada tempat untuk menjalankan migrasi. Data yang tersimpan di browser bisa saja berasal dari versi aplikasi yang belum punya field tertentu. Karena itu `persist` diberi fungsi `merge` sendiri:

```ts
merge: (persisted, current) => {
  const p = persisted as Partial<Pick<CvStore, "cvData">> | undefined;
  if (!p?.cvData) return current;
  return {
    ...current,
    cvData: {
      ...DEFAULT_CV_DATA,
      ...p.cvData,
      personalInfo: {
        ...DEFAULT_CV_DATA.personalInfo,
        ...p.cvData.personalInfo,
      },
      themeConfig: {
        ...DEFAULT_CV_DATA.themeConfig,
        ...p.cvData.themeConfig,
      },
    },
  };
},
```

Nilai default dipakai sebagai alas, lalu data tersimpan menimpanya. `personalInfo` dan `themeConfig` digabung satu tingkat lebih dalam, sebab spread di level `cvData` saja akan mengganti seluruh objek itu dan field barunya hilang. Array seperti `experiences` diambil apa adanya dari data tersimpan. Jadi kalau suatu saat ada field baru di dalam item array, bagian itu perlu penanganan tambahan.

## 3. Zod sebagai sumber tipe

Bentuk data CV didefinisikan sebagai schema Zod, lalu tipe TypeScript diturunkan darinya:

```ts
export const ExperienceSchema = z.object({
  id: z.string(),
  company: z.string(),
  position: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  isCurrent: z.boolean(),
  description: z.string(),
});

export type Experience = z.infer<typeof ExperienceSchema>;
```

Perlu jujur soal cakupannya: saat ini schema tersebut berperan sebagai definisi tipe. Tidak ada pemanggilan `parse` atau `safeParse` saat runtime, dan field teksnya `z.string()` polos tanpa aturan format. Tanggal diketik sebagai teks bebas.

Penjagaan yang ada saat runtime lebih sederhana. Mencentang "masih bekerja di sini" mengosongkan dan menonaktifkan tanggal selesai, input foto dibatasi dengan `accept="image/*"`, dan item kontak yang kosong tidak dirender.

## 4. Template: warna dan layout dipisah

Tampilan CV ditentukan dua pilihan: 15 preset tema (8 kreatif, 7 bergaya ATS) dan 10 layout (5 dan 5). Preset tema adalah data murni berisi warna, font, dan gaya judul section. Layout adalah komponen React yang menerima `cvData`, `preset`, dan `settings`.

Pengaturan pengguna diterjemahkan dulu menjadi nilai siap pakai, misalnya spacing menjadi angka skala dan bentuk avatar menjadi `border-radius`:

```ts
const SPACING_MAP: Record<ThemeConfig["spacing"], number> = {
  compact: 0.75,
  normal: 1.0,
  spacious: 1.35,
};
```

Panel tema hanya menampilkan layout dari keluarga yang sama dengan temanya. Tetapi pengguna bisa berganti tema dari kreatif ke ATS sementara layout lama masih tersimpan. `CvCanvas` menangani kombinasi itu saat render:

```ts
let effectiveLayout = layout;
if (preset.group === "creative" && ATS_LAYOUTS.has(layout))
  effectiveLayout = "brutal-split-sidebar";
if (preset.group === "ats" && CREATIVE_LAYOUTS.has(layout))
  effectiveLayout = "ats-traditional";
```

Pilihan di store tidak diubah, hanya hasil rendernya yang dikoreksi. Karena konten terpisah dari presentasi, berganti template tidak menyentuh isi CV sama sekali.

## 5. Foto diproses di canvas

Foto dibaca dengan `FileReader` menjadi data URL dan masuk ke `personalInfo.photo`, tanpa upload ke mana pun. Untuk memotongnya, `react-easy-crop` menyediakan UI dengan rasio 1:1 dan slider zoom, lalu hasil koordinat pikselnya digambar ulang di elemen canvas:

```ts
ctx.drawImage(
  image,
  pixelCrop.x,
  pixelCrop.y,
  pixelCrop.width,
  pixelCrop.height,
  0,
  0,
  pixelCrop.width,
  pixelCrop.height,
);

return canvas.toDataURL("image/jpeg", 0.92);
```

Hasilnya data URL JPEG yang menggantikan foto sebelumnya di store.

## 6. PDF lewat dialog print browser

Tidak ada library PDF di dependensinya. Tombol Print dan Download PDF sama-sama memanggil `window.print()`:

```ts
const triggerPrint = (filename: string, onDone?: () => void) => {
  const prev = document.title;
  document.title = filename;

  const handleAfterPrint = () => {
    document.title = prev;
    window.removeEventListener("afterprint", handleAfterPrint);
    onDone?.();
  };
  window.addEventListener("afterprint", handleAfterPrint);

  window.print();
};
```

Judul dokumen diganti sementara menjadi `CV-Nama-Lengkap`, yang umumnya dipakai browser sebagai nama file saat menyimpan PDF, lalu dikembalikan pada event `afterprint`. Bedanya, tombol Download PDF juga membuka modal dukungan setelah dialog print ditutup.

Sisanya dikerjakan CSS:

```css
@media print {
  body * {
    visibility: hidden !important;
  }

  #cv-canvas,
  #cv-canvas * {
    visibility: visible !important;
  }

  #cv-canvas {
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    width: 210mm !important;
    min-height: 297mm !important;
    transform: none !important;
    /* ... */
  }

  @page {
    size: A4 portrait;
    margin: 0;
  }
}
```

Di layar, kanvas berukuran tetap 794 × 1123 px. Supaya muat di panel sempit, komponen `CanvasScaler` mengukur lebar container dengan `ResizeObserver` dan menerapkan `transform: scale()` pada pembungkusnya, sehingga layout di dalam kanvas tetap dihitung pada ukuran aslinya.

## 7. Batas klaim privasi

"Tanpa server" di sini berarti data CV tidak dikirim ke backend, karena memang tidak ada backend yang menerimanya. Itu tidak sama dengan halaman tanpa request pihak ketiga: font web, misalnya, masih dimuat dari Google Fonts. Penyimpanan lokal juga berarti data terikat pada browser tersebut. Pindah perangkat atau menghapus data situs berarti mulai dari awal.

## Pelajaran

- `partialize` membuat batas yang jelas antara dokumen pengguna dan state UI.
- Penyimpanan di client tetap butuh strategi migrasi. `merge` dengan nilai default adalah bentuk paling sederhananya, dan perlu diperhatikan sampai kedalaman mana ia menggabungkan.
- Schema Zod yang hanya dipakai untuk `z.infer` memberi tipe, bukan validasi runtime.
- Pisahkan konten, tema, dan layout, lalu koreksi kombinasi yang tidak cocok di satu titik render.
- `window.print()` plus `@media print` adalah jalur export PDF tanpa dependensi tambahan.
- Tulis klaim privasi sesempit yang benar-benar dijamin kode.

## Baca juga

- [Aplikasi local-first tanpa backend](/blog/aplikasi-local-first-tanpa-backend-dexie)
- [Menjalankan latihan kode di browser](/blog/latihan-kode-di-browser-ruang-materi)
