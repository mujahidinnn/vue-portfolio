---
title: "Learning Angular from Scratch by Building a Task Notes App"
description: An Angular tutorial for beginners covering components, signals, control flow, forms, services, routing, and data fetching through one complete app
date: 2026-12-16
thumbnail: /blog/angular-dari-nol.webp
---

Angular is often seen as heavy for beginners. It used to be true that you had a lot to learn before you could show a single button. Today's Angular is much leaner. Components are standalone with no NgModule, state uses signals, and templates have the `@if` and `@for` syntax that is easy to read.

We will learn the most enjoyable way, by building a task notes app from nothing to finished. This tutorial uses Angular 22.

## Goals

Here is what our app will be able to do.

- add, check off, delete, and filter tasks
- save data in `localStorage`
- have two pages with routing
- fetch sample tasks from an API

## Prerequisites

- a Node.js version supported by Angular 22, which means 22.22.3 or newer, 24.15 or newer, or 26
- basic knowledge of HTML, CSS, and TypeScript
- a code editor, VS Code with the Angular Language Service extension is recommended
- a cup of coffee

Check your Node version with `node -v`. If it is too old, update it through nvm or the official installer first.

## 1. Create the project

```bash
npm install -g @angular/cli@22
ng new catatan-tugas
cd catatan-tugas
ng serve
```

When asked, choose CSS for the stylesheet and `No` for server-side rendering, and leave the other questions at their defaults. Open `http://localhost:4200` and you will see the default page.

Files you need to know.

- `src/main.ts` starts the app
- `src/app/app.ts` is the root component
- `src/app/app.config.ts` holds the global configuration
- `src/app/app.routes.ts` holds the list of pages

## 2. Create a service for the data

The task data is used by more than one page, so it belongs in a service, not in a component. Create the file `src/app/tugas.service.ts`.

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

A `signal` is a container for a value that tells Angular when its content changes. You read the value by calling it like a function, `this._daftar()`. You change it with `set` or `update`.

`providedIn: 'root'` means there is only one instance of the service for the whole app. `asReadonly()` lets components only read, so changes have to go through the service's methods. `effect` runs again every time a signal it reads changes, which suits syncing to `localStorage`.

When changing an array, always create a new array.

```ts
tambah(judul: string): void {
  const baru: Tugas = { id: crypto.randomUUID(), judul, selesai: false };
  this._daftar.update((daftar) => [...daftar, baru]);
}
```

If you only use `push`, the array reference stays the same and the signal thinks nothing changed.

## 3. A component for one task

Create the folder and file `src/app/item/item.ts`. This component receives data from its parent through `input` and sends events up through `output`.

```ts
export class Item {
  readonly tugas = input.required<Tugas>();
  readonly ubah = output<void>();
  readonly hapus = output<void>();
}
```

`input.required` makes the compiler complain if the parent forgets to pass the data. The value is a signal, so in the template you write `tugas().judul`. This component knows nothing about the service. It only displays and reports, which makes it easy to reuse.

In the template, `[checked]` binds a property, while `(change)` listens for an event.

## 4. The list page

Create `src/app/daftar/daftar.ts`. Here we get the service with `inject` and set up the filter state.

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

`computed` is a derived value. It is recalculated only when the list or the filter changes. Do not store the filter result in a separate signal, because then you have to keep it in sync yourself.

## 5. A form with validation

For input, we use reactive forms.

```ts
protected readonly judul = new FormControl('', {
  nonNullable: true,
  validators: [Validators.required, Validators.pattern(/\S/)],
});
```

The `required` validator rejects empty input, and `pattern(/\S/)` rejects input that contains only spaces. `ReactiveFormsModule` has to be added to the component's `imports` so that `[formControl]` is recognized. Since we do not use `ngSubmit`, we call `preventDefault()` so the page does not reload.

In `daftar.html`, the loop and the empty state are written like this.

```html
@for (t of terlihat(); track t.id) {
  <app-item [tugas]="t" (ubah)="service.ubahStatus(t.id)" (hapus)="service.hapus(t.id)" />
} @empty {
  <p>Belum ada tugas di sini.</p>
}
```

`track` is required. Angular uses it to tell which rows changed, so it does not need to redraw the whole list.

## 6. Fetch data from an API

Create `src/app/inspirasi/inspirasi.ts`. To fetch data, Angular provides `httpResource`.

```ts
protected readonly todos = httpResource<Todo[]>(
  () => 'https://jsonplaceholder.typicode.com/todos?_limit=5',
);
```

We do not need to build loading and error state ourselves. The resource already has `isLoading()`, `error()`, `value()`, and `reload()`. We check `hasValue()` before reading `value()`, because reading `value()` when the request failed throws an error.

`httpResource` is used for fetching data. To save or delete data on the server, use `HttpClient`.

## 7. Routing

Fill in `src/app/app.routes.ts`.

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

`loadComponent` means the code for the Inspirasi page is only downloaded when that page is opened. The `**` route catches addresses that are not recognized. The `title` property automatically becomes the browser tab title.

Finally, replace the contents of `app.ts` with the version in the Full Code section. We write its template directly in that file, so delete the default files that are no longer used.

```bash
rm src/app/app.html src/app/app.css src/app/app.spec.ts
```

The root component only needs a menu and a `router-outlet`, which is where the active page is shown. Use `routerLink`, not `href`, so that moving between pages does not reload the app.

## 8. Build

```bash
ng build
```

The output is in `dist/catatan-tugas/browser` and can be uploaded to static hosting. Because this app uses routing, configure the hosting to send all addresses to `index.html`.

## Full Code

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

`app.routes.ts` is the same as the one in Step 7, while `app.config.ts` and `main.ts` stay as the CLI generated them.

## Common Errors

**`Can't bind to 'formControl' since it isn't a known property of 'input'`**
`ReactiveFormsModule` is not yet in the component's `imports`.

**`'app-item' is not a known element`**
The `Item` component has not been added to `imports`. In a standalone component, anything the template uses has to be imported.

**The screen shows function code instead of the value**
You forgot to call the signal. Write `filter()`, not `filter`.

**Data does not change on screen**
You probably modified an object or array directly. Create a new copy inside `update`.

**`Node.js version ... is not supported`**
Your Node version is too old. Update it according to the list in the Prerequisites section.

**404 page on refresh on the hosting**
The server does not yet send all addresses to `index.html`.

## Summary

Through one small app, you have used the core parts of Angular, which are standalone components, signals, `computed` and `effect`, `input` and `output`, services with `inject`, control flow, reactive forms, lazy routing, and `httpResource`.

For the next step, try adding a feature to edit a task title, then write unit tests for `TugasService` with `ng test`.

Happy coding, and I hope this helps.

## References

- [Angular installation](https://angular.dev/installation)
- [Signals](https://angular.dev/guide/signals)
- [Control flow in templates](https://angular.dev/guide/templates/control-flow)
- [Routing](https://angular.dev/guide/routing)
- [httpResource](https://angular.dev/guide/http/http-resource)
