---
title: "Tutorial Validasi Form dengan React Hook Form dan Zod"
description: Satu skema untuk validasi dan tipe TypeScript, pesan error per field, dan error dari server.
date: 2026-12-16
thumbnail: /blog/validasi-form-react-hook-form-zod.webp
draft: true
---

```bash
npm i react-hook-form zod @hookform/resolvers
```

## 1. Skema

```ts
import { z } from "zod";

const skema = z.object({
  nama: z.string().trim().min(3, "Minimal 3 karakter"),
  email: z.string().email("Email tidak valid"),
  jumlah: z.coerce.number().int().positive("Harus lebih dari 0"),
});
type Masukan = z.input<typeof skema>;
type Data = z.output<typeof skema>;
```

`z.coerce.number()` diperlukan karena nilai dari `<input>` berupa string.

## 2. Form

```tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

export function FormPesanan() {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } =
    useForm<Masukan, unknown, Data>({ resolver: zodResolver(skema) });

  const kirim = handleSubmit(async (data) => {
    const res = await fetch("/api/pesanan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.status === 409) setError("email", { message: "Email sudah dipakai" });
  });

  return (
    <form onSubmit={kirim} noValidate>
      <label>Nama <input {...register("nama")} /></label>
      {errors.nama && <p role="alert">{errors.nama.message}</p>}

      <label>Email <input type="email" {...register("email")} /></label>
      {errors.email && <p role="alert">{errors.email.message}</p>}

      <label>Jumlah <input type="number" {...register("jumlah")} /></label>
      {errors.jumlah && <p role="alert">{errors.jumlah.message}</p>}

      <button disabled={isSubmitting}>Kirim</button>
    </form>
  );
}
```

Validasi di browser hanya untuk kenyamanan. Server tetap harus memvalidasi ulang.
