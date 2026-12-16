---
title: "Tutorial Validasi Form dengan React Hook Form dan Zod"
description: Satu skema untuk validasi dan tipe TypeScript, pesan error per field, dan error dari server.
date: 2026-12-16
thumbnail: /blog/validasi-form-react-hook-form-zod.webp
---

Form terlihat sederhana sampai kamu harus mengurus pesan error per field, tombol yang tidak boleh diklik dua kali, angka yang ternyata berupa string, dan error yang baru diketahui server. Menulis semuanya dengan `useState` cepat sekali menjadi berantakan.

Di tutorial ini kamu akan membuat form pesanan dengan React Hook Form dan Zod. React Hook Form mengelola nilai dan status form, sedangkan Zod menyimpan aturan validasi dalam satu skema yang sekaligus menghasilkan tipe TypeScript. Hasil akhirnya, yaitu validasi per field, aturan yang bergantung antar field, error dari server, dan form yang tetap aksesibel.

## Prasyarat

- Node.js versi LTS dan npm.
- Dasar React dan TypeScript.
- Zod versi 4 dan `@hookform/resolvers` versi 5 atau lebih baru.

## 1. Siapkan proyek

```bash
npm create vite@latest form-pesanan -- --template react-ts
cd form-pesanan
npm install
npm install react-hook-form zod @hookform/resolvers
npm run dev
```

Tiga paket tambahan punya peran berbeda. `react-hook-form` untuk state form, `zod` untuk skema, dan `@hookform/resolvers` sebagai jembatan yang mengubah error Zod menjadi error form.

## 2. Tulis skema

```ts
// src/skema.ts
import { z } from "zod";

export const skema = z
  .object({
    nama: z.string().trim().min(3, "Minimal 3 karakter"),
    email: z.email("Email tidak valid"),
    jumlah: z.coerce
      .number("Harus berupa angka")
      .int("Harus bilangan bulat")
      .positive("Harus lebih dari 0"),
    pengiriman: z.enum(["ambil", "kurir"]),
    alamat: z.string().trim(),
    setuju: z.boolean().refine((v) => v, "Kamu harus menyetujui syarat"),
  })
  .refine((d) => d.pengiriman === "ambil" || d.alamat.length >= 10, {
    path: ["alamat"],
    message: "Alamat minimal 10 karakter untuk pengiriman kurir",
  });

export type Masukan = z.input<typeof skema>;
export type Data = z.output<typeof skema>;
```

Skema ini adalah satu-satunya tempat aturan ditulis. `z.coerce.number()` diperlukan karena nilai `<input>` selalu berupa string. Perhatikan bahwa string kosong dikonversi menjadi `0`, sehingga input kosong akan memunculkan pesan "Harus lebih dari 0". `refine` di tingkat objek dipakai untuk aturan antar field, dan `path` menentukan di field mana pesannya muncul.

Ada dua tipe karena data sebelum dan sesudah validasi bisa berbeda. `Masukan` adalah apa yang dipegang form, sedangkan `Data` adalah hasil bersih. Teks sudah di-trim dan `jumlah` sudah pasti `number`.

## 3. Hubungkan skema ke form

```tsx
const {
  register,
  handleSubmit,
  formState: { errors, isSubmitting },
} = useForm<Masukan, unknown, Data>({
  resolver: zodResolver(skema),
  defaultValues: { nama: "", email: "", jumlah: 1, pengiriman: "ambil", alamat: "", setuju: false },
  mode: "onTouched",
});
```

Tiga parameter generik `useForm` adalah tipe nilai form, tipe context, dan tipe hasil setelah validasi. Dengan itu, callback submit menerima `Data`, bukan string mentah. `defaultValues` membuat nilai awal jelas dan dipakai oleh `reset`. `mode: "onTouched"` menampilkan error setelah pengguna meninggalkan sebuah field, lalu memperbaruinya saat ia mengetik. Pengguna tidak dimarahi pada huruf pertama, tetapi juga tidak harus menunggu sampai menekan tombol kirim.

## 4. Buat komponen field

```tsx
// src/Field.tsx
import type { ReactNode } from "react";

export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
```

Pola label, input, dan pesan error berulang di setiap field, jadi layak dijadikan satu komponen. `htmlFor` membuat klik pada label memfokuskan input, dan `role="alert"` membuat pembaca layar mengumumkan pesan baru. Di inputnya, kita tambahkan `aria-invalid` dan `aria-describedby` agar pesan tersebut terhubung dengan field yang benar.

## 5. Daftarkan input dan tampilkan field bersyarat

```tsx
const pengiriman = useWatch({ control, name: "pengiriman" });

<select id="pengiriman" {...register("pengiriman")}>
  <option value="ambil">Ambil sendiri</option>
  <option value="kurir">Kurir</option>
</select>;
{pengiriman === "kurir" && <textarea {...register("alamat")} />}
```

`register("nama")` mengembalikan `name`, `onChange`, `onBlur`, dan `ref`, sehingga input tetap *uncontrolled* dan mengetik tidak merender ulang seluruh form. `useWatch` berlangganan pada satu field saja, di sini untuk memutuskan apakah kolom alamat perlu tampil. Nilai `control` diambil dari hasil `useForm`.

## 6. Kirim data dan tangani error server

Beberapa aturan hanya bisa diperiksa server, misalnya email yang sudah terdaftar. Kita tiru server dengan fungsi kecil.

```ts
// src/api.ts
import type { Data } from "./skema";

export async function kirimPesanan(data: Data) {
  await new Promise((selesai) => setTimeout(selesai, 600));
  if (data.email === "terpakai@example.com") {
    return { ok: false as const, field: "email" as const, pesan: "Email sudah dipakai" };
  }
  return { ok: true as const };
}
```

Fungsi ini mengembalikan hasil yang bentuknya jelas. Berhasil, atau gagal beserta nama field dan pesannya. Di handler submit, pesan server dipasang ke field dengan `setError`.

```tsx
const kirim = handleSubmit(async (data) => {
  try {
    const hasil = await kirimPesanan(data);
    if (!hasil.ok) {
      setError(hasil.field, { message: hasil.pesan }, { shouldFocus: true });
      return;
    }
    reset();
    setBerhasil(true);
  } catch {
    setError("root", { message: "Gagal terhubung. Coba lagi." });
  }
});
```

`handleSubmit` hanya memanggil callback jika skema lolos. Selama promise callback belum selesai, `isSubmitting` bernilai `true`, jadi tombol bisa dinonaktifkan. Kunci `root` dipakai untuk error yang bukan milik field mana pun, seperti jaringan putus. Jika kamu memakai `fetch` sungguhan, periksa `res.ok`, karena status 4xx dan 5xx tidak otomatis melempar error.

## Komponen akhir

```tsx
// src/App.tsx
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { kirimPesanan } from "./api";
import { Field } from "./Field";
import { skema, type Data, type Masukan } from "./skema";

export default function App() {
  const [berhasil, setBerhasil] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<Masukan, unknown, Data>({
    resolver: zodResolver(skema),
    defaultValues: { nama: "", email: "", jumlah: 1, pengiriman: "ambil", alamat: "", setuju: false },
    mode: "onTouched",
  });
  const pengiriman = useWatch({ control, name: "pengiriman" });

  const kirim = handleSubmit(async (data) => {
    setBerhasil(false);
    try {
      const hasil = await kirimPesanan(data);
      if (!hasil.ok) {
        setError(hasil.field, { message: hasil.pesan }, { shouldFocus: true });
        return;
      }
      reset();
      setBerhasil(true);
    } catch {
      setError("root", { message: "Gagal terhubung. Coba lagi." });
    }
  });

  const aria = (nama: keyof Masukan) => ({
    id: nama,
    "aria-invalid": Boolean(errors[nama]),
    "aria-describedby": errors[nama] ? `${nama}-error` : undefined,
  });

  return (
    <form onSubmit={kirim} noValidate>
      <Field id="nama" label="Nama" error={errors.nama?.message}>
        <input {...aria("nama")} {...register("nama")} />
      </Field>

      <Field id="email" label="Email" error={errors.email?.message}>
        <input type="email" {...aria("email")} {...register("email")} />
      </Field>

      <Field id="jumlah" label="Jumlah" error={errors.jumlah?.message}>
        <input type="number" min={1} {...aria("jumlah")} {...register("jumlah")} />
      </Field>

      <Field id="pengiriman" label="Pengiriman" error={errors.pengiriman?.message}>
        <select {...aria("pengiriman")} {...register("pengiriman")}>
          <option value="ambil">Ambil sendiri</option>
          <option value="kurir">Kurir</option>
        </select>
      </Field>

      {pengiriman === "kurir" && (
        <Field id="alamat" label="Alamat" error={errors.alamat?.message}>
          <textarea {...aria("alamat")} {...register("alamat")} />
        </Field>
      )}

      <Field id="setuju" label="Saya menyetujui syarat" error={errors.setuju?.message}>
        <input type="checkbox" {...aria("setuju")} {...register("setuju")} />
      </Field>

      {errors.root && <p role="alert">{errors.root.message}</p>}
      {berhasil && <p role="status">Pesanan terkirim.</p>}

      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Mengirim..." : "Kirim"}
      </button>
    </form>
  );
}
```

Atribut `noValidate` mematikan gelembung validasi bawaan browser supaya hanya pesan dari skema yang tampil. Coba kirim form kosong, pilih kurir dengan alamat pendek, lalu pakai `terpakai@example.com` untuk melihat error server.

## Error umum dan cara memperbaikinya

**Pesan alamat tidak muncul saat field lain masih salah.** Kalau ada field yang tipenya gagal (misalnya `jumlah` bukan angka), Zod melewati `refine` tingkat objek. Pesannya muncul setelah error tersebut diperbaiki.

**`Invalid input: expected number, received string`.** Kamu memakai `z.number()` untuk input HTML. Pakai `z.coerce.number()` atau `register("jumlah", { valueAsNumber: true })`.

**Error tipe pada `resolver` atau `handleSubmit`.** Biasanya karena hanya menulis `useForm<Data>` padahal skema mengubah tipe. Tulis ketiga generik seperti di langkah 3, dan pastikan versi resolvers cocok dengan versi Zod.

**Nilai field selalu `undefined`.** Komponen input buatan sendiri tidak meneruskan `ref` dan event dari `register`. Teruskan semua props, atau pakai `Controller` untuk komponen yang *controlled*.

**Validasi lolos di browser tetapi data buruk tetap masuk database.** Validasi frontend bisa dilewati siapa saja. Server wajib memvalidasi ulang; jika servernya TypeScript, skema yang sama bisa dipakai di sana.

## Ringkasan

Satu skema Zod memberimu aturan validasi dan tipe sekaligus. React Hook Form mengurus nilai, status submit, dan fokus ke field bermasalah. `refine` menangani aturan antar field, `setError` menampung jawaban server, dan beberapa atribut ARIA membuat semuanya bisa dipakai lebih banyak orang.

## Referensi

- [React Hook Form, useForm](https://react-hook-form.com/docs/useform)
- [React Hook Form, setError](https://react-hook-form.com/docs/useform/seterror)
- [Zod, dokumentasi](https://zod.dev/)
- [@hookform/resolvers](https://github.com/react-hook-form/resolvers)
