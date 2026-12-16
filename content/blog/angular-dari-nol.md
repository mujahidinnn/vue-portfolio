---
title: "Belajar Angular dari Nol dengan Membuat Catatan Tugas"
description: Tutorial Angular untuk pemula, membahas komponen, signal, control flow, form, service, routing, dan pengambilan data lewat satu aplikasi utuh
date: 2026-12-16
thumbnail: /blog/angular-dari-nol.webp
---

Angular sering dianggap berat untuk pemula. Dulu memang banyak yang harus dipahami sebelum bisa menampilkan satu tombol. Angular yang sekarang jauh lebih ringkas: komponen berdiri sendiri tanpa NgModule, state memakai signal, dan template punya sintaks `@if` serta `@for` yang mudah dibaca.

Kita akan belajar dengan cara yang paling enak, yaitu membuat aplikasi catatan tugas dari nol sampai jadi. Tutorial ini memakai Angular 22.

## Tujuan

Aplikasi kita nanti bisa:

- menambah, mencentang, menghapus, dan memfilter tugas
- menyimpan data di `localStorage`
- punya dua halaman dengan routing
- mengambil contoh tugas dari API

## Persiapan

- Node.js versi yang didukung Angular 22, yaitu 22.22.3 ke atas, 24.15 ke atas, atau 26
- pengetahuan dasar HTML, CSS, dan TypeScript
- editor kode, disarankan VS Code dengan ekstensi Angular Language Service
- secangkir kopi

Cek versi Node dengan `node -v`. Kalau masih lama, perbarui dulu lewat nvm atau installer resmi.

## Step 1: Buat proyek

```bash
npm install -g @angular/cli@22
ng new catatan-tugas
cd catatan-tugas
ng serve
```

Saat ditanya, pilih CSS untuk stylesheet dan `No` untuk server-side rendering, pertanyaan lainnya biarkan default. Buka `http://localhost:4200` dan kamu akan melihat halaman bawaan.

File yang perlu kamu kenal:

- `src/main.ts` menyalakan aplikasi
- `src/app/app.ts` adalah komponen utama
- `src/app/app.config.ts` berisi konfigurasi global
- `src/app/app.routes.ts` berisi daftar halaman

## Step 2: Buat service untuk data

Data tugas dipakai oleh lebih dari satu halaman, jadi tempatnya di service, bukan di komponen. Buat file `src/app/tugas.service.ts`.

```ts
@Injectable({ providedIn: 'root' })
export class TugasService {
  private readonly _daftar = signal<Tugas[]>(this.muat());
  readonly daftar = this._daftar.asReadonly();

  constructor() {
    effect(() => localStorage.setItem(KUNCI, JSON.stringify(this._daftar())));
  }
}
```

`signal` adalah wadah nilai yang memberi tahu Angular kalau isinya berubah. Membaca nilainya dengan memanggilnya seperti fungsi, `this._daftar()`. Mengubahnya dengan `set` atau `update`.

`providedIn: 'root'` berarti hanya ada satu instance service untuk seluruh aplikasi. `asReadonly()` membuat komponen hanya bisa membaca, perubahan harus lewat method service. `effect` berjalan ulang setiap kali signal yang dibacanya berubah, cocok untuk sinkronisasi ke `localStorage`.

Saat mengubah array, selalu buat array baru:

```ts
tambah(judul: string): void {
  const baru: Tugas = { id: crypto.randomUUID(), judul, selesai: false };
  this._daftar.update((daftar) => [...daftar, baru]);
}
```

Kalau kamu hanya memakai `push`, referensi array tetap sama dan signal menganggap tidak ada perubahan.

## Step 3: Komponen untuk satu tugas

Buat folder dan file `src/app/item/item.ts`. Komponen ini menerima data dari induknya lewat `input` dan mengirim kejadian ke atas lewat `output`.

```ts
export class Item {
  readonly tugas = input.required<Tugas>();
  readonly ubah = output<void>();
  readonly hapus = output<void>();
}
```

`input.required` membuat compiler menolak kalau induk lupa mengirim data. Nilainya berupa signal, jadi di template ditulis `tugas().judul`. Komponen ini tidak tahu apa pun soal service. Ia hanya menampilkan dan melapor, sehingga mudah dipakai ulang.

Di template, `[checked]` mengikat properti, sedangkan `(change)` mendengarkan event.

## Step 4: Halaman daftar

Buat `src/app/daftar/daftar.ts`. Di sini kita mengambil service dengan `inject` dan menyiapkan state filter.

```ts
protected readonly service = inject(TugasService);
protected readonly filter = signal<Filter>('semua');

protected readonly terlihat = computed(() => {
  const semua = this.service.daftar();
  if (this.filter() === 'semua') return semua;
  const harusSelesai = this.filter() === 'selesai';
  return semua.filter((t) => t.selesai === harusSelesai);
});
```

`computed` adalah nilai turunan. Ia dihitung ulang hanya ketika daftar atau filter berubah. Jangan menyimpan hasil filter di signal terpisah, karena kamu jadi harus menyinkronkannya sendiri.

## Step 5: Form dengan validasi

Untuk input, kita pakai reactive forms:

```ts
protected readonly judul = new FormControl('', {
  nonNullable: true,
  validators: [Validators.required, Validators.pattern(/\S/)],
});
```

Validator `required` menolak input kosong, dan `pattern(/\S/)` menolak input yang hanya berisi spasi. `ReactiveFormsModule` harus dimasukkan ke `imports` komponen supaya `[formControl]` dikenali. Karena tidak memakai `ngSubmit`, kita panggil `preventDefault()` agar halaman tidak dimuat ulang.

Di `daftar.html`, perulangan dan kondisi kosong ditulis begini:

```html
@for (t of terlihat(); track t.id) {
  <app-item [tugas]="t" (ubah)="service.ubahStatus(t.id)" (hapus)="service.hapus(t.id)" />
} @empty {
  <p>Belum ada tugas di sini.</p>
}
```

`track` wajib diisi. Angular memakainya untuk mengenali baris mana yang berubah, sehingga tidak perlu menggambar ulang seluruh daftar.

## Step 6: Ambil data dari API

Buat `src/app/inspirasi/inspirasi.ts`. Untuk mengambil data, Angular menyediakan `httpResource`:

```ts
protected readonly todos = httpResource<Todo[]>(
  () => 'https://jsonplaceholder.typicode.com/todos?_limit=5',
);
```

Kita tidak perlu membuat state loading dan error sendiri. Resource sudah punya `isLoading()`, `error()`, `value()`, dan `reload()`. Kita cek `hasValue()` sebelum membaca `value()`, karena membaca `value()` saat request gagal akan melempar error.

`httpResource` dipakai untuk mengambil data. Untuk menyimpan atau menghapus data ke server, gunakan `HttpClient`.

## Step 7: Routing

Isi `src/app/app.routes.ts`:

```ts
import { Routes } from '@angular/router';
import { Daftar } from './daftar/daftar';

export const routes: Routes = [
  { path: '', component: Daftar, title: 'Daftar Tugas' },
  {
    path: 'inspirasi',
    loadComponent: () => import('./inspirasi/inspirasi').then((m) => m.Inspirasi),
    title: 'Inspirasi Tugas',
  },
  { path: '**', redirectTo: '' },
];
```

`loadComponent` membuat kode halaman Inspirasi baru diunduh saat halamannya dibuka. Route `**` menangkap alamat yang tidak dikenal. Properti `title` otomatis menjadi judul tab browser.

Terakhir, ganti isi `app.ts` dengan versi di bagian Kode Lengkap. Template-nya kita tulis langsung di file tersebut, jadi hapus file bawaan yang tidak dipakai:

```bash
rm src/app/app.html src/app/app.css src/app/app.spec.ts
```

Komponen utama cukup berisi menu dan `router-outlet`, yaitu tempat halaman aktif ditampilkan. Gunakan `routerLink`, bukan `href`, supaya perpindahan halaman tidak memuat ulang aplikasi.

## Step 8: Build

```bash
ng build
```

Hasilnya ada di `dist/catatan-tugas/browser` dan bisa diunggah ke hosting statis. Karena aplikasi ini memakai routing, atur hosting agar semua alamat diarahkan ke `index.html`.

## Kode Lengkap

`src/app/tugas.service.ts`

```ts
import { Injectable, effect, signal } from '@angular/core';

export interface Tugas {
  id: string;
  judul: string;
  selesai: boolean;
}

const KUNCI = 'catatan-tugas';

@Injectable({ providedIn: 'root' })
export class TugasService {
  private readonly _daftar = signal<Tugas[]>(this.muat());
  readonly daftar = this._daftar.asReadonly();

  constructor() {
    effect(() => localStorage.setItem(KUNCI, JSON.stringify(this._daftar())));
  }

  tambah(judul: string): void {
    const baru: Tugas = { id: crypto.randomUUID(), judul, selesai: false };
    this._daftar.update((daftar) => [...daftar, baru]);
  }

  ubahStatus(id: string): void {
    this._daftar.update((daftar) =>
      daftar.map((t) => (t.id === id ? { ...t, selesai: !t.selesai } : t)),
    );
  }

  hapus(id: string): void {
    this._daftar.update((daftar) => daftar.filter((t) => t.id !== id));
  }

  private muat(): Tugas[] {
    try {
      return JSON.parse(localStorage.getItem(KUNCI) ?? '[]');
    } catch {
      return [];
    }
  }
}
```

`src/app/item/item.ts`

```ts
import { Component, input, output } from '@angular/core';
import { Tugas } from '../tugas.service';

@Component({
  selector: 'app-item',
  template: `
    <label [class.selesai]="tugas().selesai">
      <input type="checkbox" [checked]="tugas().selesai" (change)="ubah.emit()" />
      {{ tugas().judul }}
    </label>
    <button type="button" (click)="hapus.emit()">Hapus</button>
  `,
  styles: `
    :host { display: flex; justify-content: space-between; padding: 8px 0; }
    .selesai { text-decoration: line-through; opacity: 0.6; }
  `,
})
export class Item {
  readonly tugas = input.required<Tugas>();
  readonly ubah = output<void>();
  readonly hapus = output<void>();
}
```

`src/app/daftar/daftar.ts`

```ts
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Item } from '../item/item';
import { TugasService } from '../tugas.service';

type Filter = 'semua' | 'aktif' | 'selesai';

@Component({
  selector: 'app-daftar',
  imports: [ReactiveFormsModule, Item],
  templateUrl: './daftar.html',
})
export class Daftar {
  protected readonly service = inject(TugasService);
  protected readonly pilihan: Filter[] = ['semua', 'aktif', 'selesai'];
  protected readonly filter = signal<Filter>('semua');

  protected readonly judul = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  protected readonly terlihat = computed(() => {
    const semua = this.service.daftar();
    if (this.filter() === 'semua') return semua;
    const harusSelesai = this.filter() === 'selesai';
    return semua.filter((t) => t.selesai === harusSelesai);
  });

  protected simpan(event: Event): void {
    event.preventDefault();
    if (this.judul.invalid) return;
    this.service.tambah(this.judul.value.trim());
    this.judul.reset();
  }
}
```

`src/app/daftar/daftar.html`

```html
<form (submit)="simpan($event)">
  <label for="judul">Tugas baru</label>
  <input id="judul" [formControl]="judul" />
  <button type="submit">Tambah</button>
</form>

<nav aria-label="Filter tugas">
  @for (p of pilihan; track p) {
    <button type="button" [attr.aria-pressed]="filter() === p" (click)="filter.set(p)">
      {{ p }}
    </button>
  }
</nav>

@for (t of terlihat(); track t.id) {
  <app-item [tugas]="t" (ubah)="service.ubahStatus(t.id)" (hapus)="service.hapus(t.id)" />
} @empty {
  <p>Belum ada tugas di sini.</p>
}
```

`src/app/inspirasi/inspirasi.ts`

```ts
import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { TugasService } from '../tugas.service';

interface Todo {
  id: number;
  title: string;
}

@Component({
  selector: 'app-inspirasi',
  template: `
    @if (todos.isLoading()) {
      <p>Memuat...</p>
    } @else if (todos.error()) {
      <p>Gagal memuat data.</p>
      <button type="button" (click)="todos.reload()">Coba lagi</button>
    } @else if (todos.hasValue()) {
      <ul>
        @for (todo of todos.value(); track todo.id) {
          <li>
            {{ todo.title }}
            <button type="button" (click)="service.tambah(todo.title)">Ambil</button>
          </li>
        }
      </ul>
    }
  `,
})
export class Inspirasi {
  protected readonly service = inject(TugasService);
  protected readonly todos = httpResource<Todo[]>(
    () => 'https://jsonplaceholder.typicode.com/todos?_limit=5',
  );
}
```

`src/app/app.ts`

```ts
import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  template: `
    <main>
      <h1>Catatan Tugas</h1>
      <nav>
        <a routerLink="/">Daftar</a> |
        <a routerLink="/inspirasi">Inspirasi</a>
      </nav>
      <router-outlet />
    </main>
  `,
})
export class App {}
```

`src/styles.css`

```css
body { font-family: system-ui, sans-serif; margin: 0; padding: 16px; }
main { max-width: 480px; margin: 0 auto; }
nav { margin: 16px 0; }
button[aria-pressed='true'] { background: #1d4ed8; color: white; }
```

`app.routes.ts` sama dengan yang ada di Step 7, sedangkan `app.config.ts` dan `main.ts` tetap bawaan CLI.

## Error yang Sering Muncul

**`Can't bind to 'formControl' since it isn't a known property of 'input'`**
`ReactiveFormsModule` belum ada di `imports` komponen.

**`'app-item' is not a known element`**
Komponen `Item` belum ditambahkan ke `imports`. Di komponen standalone, apa pun yang dipakai template harus diimpor.

**Tampilan menampilkan kode fungsi, bukan nilai**
Kamu lupa memanggil signal. Tulis `filter()`, bukan `filter`.

**Data tidak berubah di layar**
Kemungkinan kamu memodifikasi objek atau array secara langsung. Buat salinan baru di dalam `update`.

**`Node.js version ... is not supported`**
Versi Node terlalu lama. Perbarui sesuai daftar di bagian Persiapan.

**Halaman 404 saat refresh di hosting**
Server belum mengarahkan semua alamat ke `index.html`.

## Rangkuman

Lewat satu aplikasi kecil, kamu sudah memakai bagian inti Angular: komponen standalone, signal, `computed` dan `effect`, `input` dan `output`, service dengan `inject`, control flow, reactive forms, routing lazy, dan `httpResource`.

Langkah berikutnya, coba tambahkan fitur ubah judul tugas, lalu buat unit test untuk `TugasService` dengan `ng test`.

Selamat mencoba, semoga bermanfaat.

## Referensi

- [Instalasi Angular](https://angular.dev/installation)
- [Signals](https://angular.dev/guide/signals)
- [Control flow di template](https://angular.dev/guide/templates/control-flow)
- [Routing](https://angular.dev/guide/routing)
- [httpResource](https://angular.dev/guide/http/http-resource)
