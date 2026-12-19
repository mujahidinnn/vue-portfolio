---
title: "Form Validation Tutorial with React Hook Form and Zod"
description: One schema for validation and TypeScript types, per-field error messages, and errors from the server.
date: 2026-12-16
thumbnail: /blog/validasi-form-react-hook-form-zod.webp
---

Forms look simple until you have to deal with per-field error messages, buttons that must not be clicked twice, numbers that turn out to be strings, and errors that only the server knows about. Writing all of it with `useState` gets messy very quickly.

In this tutorial you will build an order form with React Hook Form and Zod. React Hook Form manages the values and state of the form, while Zod keeps the validation rules in one schema that also produces the TypeScript types. The end result has per-field validation, rules that depend on other fields, server errors, and a form that stays accessible.

## Prerequisites

- Node.js LTS and npm.
- React and TypeScript basics.
- Zod version 4 and `@hookform/resolvers` version 5 or newer.

## 1. Set up the project

```bash
npm create vite@latest form-pesanan -- --template react-ts
cd form-pesanan
npm install
npm install react-hook-form zod @hookform/resolvers
npm run dev
```

The three extra packages have different roles. `react-hook-form` handles form state, `zod` handles the schema, and `@hookform/resolvers` is the bridge that turns Zod errors into form errors.

## 2. Write the schema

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

This schema is the only place where the rules are written. `z.coerce.number()` is needed because the value of an `<input>` is always a string. Note that an empty string is converted to `0`, so an empty input will show the message "Harus lebih dari 0" (it means "Must be greater than 0"). An object-level `refine` is used for rules across fields, and `path` decides which field the message appears on.

There are two types because the data before and after validation can differ. `Masukan` is what the form holds, while `Data` is the clean result. Text has been trimmed and `jumlah` is guaranteed to be a `number`.

## 3. Connect the schema to the form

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

The three generic parameters of `useForm` are the form value type, the context type, and the type of the result after validation. With that, the submit callback receives `Data`, not raw strings. `defaultValues` makes the initial values explicit and is used by `reset`. `mode: "onTouched"` shows errors after the user leaves a field, then updates them as the user types. The user is not scolded at the first letter, but also does not have to wait until pressing the submit button.

## 4. Build the field component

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

The pattern of label, input, and error message repeats on every field, so it is worth making into one component. `htmlFor` makes clicking the label focus the input, and `role="alert"` makes screen readers announce the new message. On the input itself, we add `aria-invalid` and `aria-describedby` so the message is linked to the right field.

## 5. Register inputs and show conditional fields

```tsx
const pengiriman = useWatch({ control, name: "pengiriman" });

<select id="pengiriman" {...register("pengiriman")}>
  <option value="ambil">Ambil sendiri</option>
  <option value="kurir">Kurir</option>
</select>;
{pengiriman === "kurir" && <textarea {...register("alamat")} />}
```

`register("nama")` returns `name`, `onChange`, `onBlur`, and `ref`, so the input stays *uncontrolled* and typing does not re-render the whole form. `useWatch` subscribes to a single field only, here to decide whether the address field needs to show. The `control` value comes from the result of `useForm`.

## 6. Submit the data and handle server errors

Some rules can only be checked by the server, for example an email that is already registered. We imitate the server with a small function.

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

This function returns a result with a clear shape. Either success, or failure along with the field name and the message. In the submit handler, the server message is attached to the field with `setError`.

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

`handleSubmit` only calls the callback if the schema passes. While the callback's promise has not finished, `isSubmitting` is `true`, so the button can be disabled. The `root` key is used for errors that do not belong to any field, such as a dropped network connection. If you use a real `fetch`, check `res.ok`, because 4xx and 5xx statuses do not throw an error automatically.

## The final component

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

The `noValidate` attribute turns off the browser's built-in validation bubbles so only the messages from the schema show. Try submitting an empty form, choose courier with a short address, then use `terpakai@example.com` to see the server error.

## Common errors and how to fix them

**The address message does not show while other fields are still wrong.** If a field fails on type (for example `jumlah` is not a number), Zod skips the object-level `refine`. The message appears after that error is fixed.

**`Invalid input: expected number, received string`.** You used `z.number()` for an HTML input. Use `z.coerce.number()` or `register("jumlah", { valueAsNumber: true })`.

**Type errors on `resolver` or `handleSubmit`.** Usually because you only wrote `useForm<Data>` while the schema transforms the type. Write all three generics as in step 3, and make sure the resolvers version matches the Zod version.

**A field's value is always `undefined`.** A custom input component does not pass along the `ref` and events from `register`. Pass all the props through, or use `Controller` for *controlled* components.

**Validation passes in the browser but bad data still gets into the database.** Frontend validation can be bypassed by anyone. The server must validate again, and if the server is TypeScript, the same schema can be used there.

## Summary

One Zod schema gives you the validation rules and the types at once. React Hook Form takes care of values, submit state, and focus on the problem field. `refine` handles rules across fields, `setError` carries the server's answer, and a few ARIA attributes make everything usable by more people.

## References

- [React Hook Form, useForm](https://react-hook-form.com/docs/useform)
- [React Hook Form, setError](https://react-hook-form.com/docs/useform/seterror)
- [Zod, documentation](https://zod.dev/)
- [@hookform/resolvers](https://github.com/react-hook-form/resolvers)
