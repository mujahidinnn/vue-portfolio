---
title: "Dark Mode Tutorial with Tailwind CSS v4 Without the Flash"
description: A dark class, following the system setting, saving the choice, and preventing the flash of the light theme.
date: 2026-12-16
thumbnail: /blog/dark-mode-tailwind-tanpa-kedip.webp
---

In this tutorial you will build a theme toggle with three options. **Light**, **Dark**, and **System**. The user's choice is saved, stays in effect after the page reloads, follows along when the operating system theme changes, and the page doesn't flash white when it opens in dark mode.

That flash comes from the order in which the browser works. If the HTML is already painted in light colors, and JavaScript only adds the dark theme a moment later, the eye catches a white flicker in between. The solution is to decide the theme before the first pixel is painted.

## Prerequisites

- The latest LTS version of Node.js and npm.
- HTML, CSS, and TypeScript basics.
- Having used Tailwind utility classes before.

The example here uses Vite without a UI framework so the focus stays on the theme. The same technique applies in React, Vue, or Svelte.

## 1. Set up the project

```bash
npm create vite@latest dark-demo -- --template vanilla-ts
cd dark-demo
npm install
npm install tailwindcss @tailwindcss/vite
```

Tailwind CSS v4 ships an official plugin for Vite, so you need neither `tailwind.config.js` nor PostCSS configuration. Register the plugin in `vite.config.ts`.

```ts
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
});
```

## 2. Enable the class-based dark variant

By default, the `dark:` variant in Tailwind v4 follows the `prefers-color-scheme` media query. That is enough if your site only mirrors the system theme. Since we want a toggle, the variant needs to depend on the `dark` class on the `<html>` element. Replace the contents of `src/style.css`.

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));
```

`@custom-variant` redefines what `dark:` means. The selector matches an element with the `dark` class along with all its descendants. The `:where()` wrapper gives it zero specificity, so dark utilities are not hard to override.

## 3. Define colors through variables

Writing `bg-white dark:bg-neutral-900` in every component gets tiring fast and is easy to miss. It is tidier to name colors by their role and let only the values change. Add this below the previous lines.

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

Variables inside `@theme` automatically generate utilities such as `bg-latar`, `text-teks`, and `border-garis`. Those utilities read their values through `var()`, so when `.dark` overrides the variables, every component changes color without a single `dark:`. The `color-scheme` property tells the browser to darken the scrollbar, inputs, and built-in dropdowns too.

## 4. Apply the theme before the page is painted

This is the step that removes the flash. Put a plain script inside the `<head>` of `index.html`.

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

An inline script without `type="module"` runs right when the parser meets it, before the `<body>` is painted. Module scripts are always deferred, so this logic must not be moved into `main.ts`. The `try` wrapper is needed because accessing `localStorage` can throw an error if the browser blocks storage.

Note the rule. The values `dark` and `light` mean an explicit choice. No value means follow the system.

## 5. Write the theme logic

Create the file `src/tema.ts`.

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

`bacaTema` only accepts known values, so corrupted storage contents are treated as "system". `pilihTema` removes the key when the user goes back to system. `pantauTema` handles two outside changes. The operating system theme switches, and the user changes the theme in another tab. The `storage` event is only sent to tabs other than the one that wrote.

## 6. Wire up the interface

We use three radio buttons. This built-in element can already be operated with a keyboard and read by screen readers. Here is the full version of `index.html`.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Dark Mode Without the Flash</title>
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
      <h1 class="text-2xl font-bold">Display Settings</h1>
      <fieldset class="border-garis flex gap-4 rounded border p-4">
        <legend class="px-1">Theme</legend>
        <label><input type="radio" name="tema" value="light" /> Light</label>
        <label><input type="radio" name="tema" value="dark" /> Dark</label>
        <label><input type="radio" name="tema" value="system" /> System</label>
      </fieldset>
      <p class="dark:italic">This text is italic only in dark mode.</p>
    </main>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

Then replace the contents of `src/main.ts`.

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

`tandaiPilihan` syncs the radio buttons with the saved choice, both when the page opens and when another tab changes it. The paragraph with the `dark:italic` class is only there to prove that the variant from step 2 works.

## 7. Try it out

```bash
npm run build
npm run preview
```

Test the flash on the build output. On the dev server, Vite injects CSS through JavaScript so the page can appear unstyled for a moment, while the build loads CSS through a `<link>` in the `<head>`.

Go through this checklist, which is to pick Dark then reload, pick System then change the theme in the operating system, open two tabs, and try slowing down the network in DevTools.

## Common errors

**The `dark:` classes have no effect when the toggle is pressed.** The `@custom-variant` line is missing or sits in a CSS file that isn't imported. Without that line, `dark:` keeps following the system.

**It still flashes white.** The theme script is at the end of `<body>`, uses `type="module"`, or has `defer`. Turn it back into a plain inline script in the `<head>`.

**The inline script is blocked.** If your site uses a Content Security Policy, allow that script with a `sha256-...` hash or a nonce. Avoid opening up `unsafe-inline` just for this.

**A hydration mismatch warning in Next.js.** The script changes the `<html>` class before React takes over. Add `suppressHydrationWarning` to the `<html>` element.

**Every element animates when the page opens.** You applied `transition` to all elements. Limit transitions to the components that actually need them.

## Summary

A tidy dark mode has four parts, which are a class-based `dark` variant, colors named by their role, a small script in the `<head>` that decides the theme before the page is painted, and a module that saves the choice and follows system changes. When adding a new color, just register it in `@theme` and give its dark value in `.dark`.

## References

- [Tailwind CSS, Dark mode](https://tailwindcss.com/docs/dark-mode)
- [Tailwind CSS, Theme variables](https://tailwindcss.com/docs/theme)
- [Tailwind CSS, Installation with Vite](https://tailwindcss.com/docs/installation/using-vite)
- [MDN, prefers-color-scheme](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-color-scheme)
- [MDN, color-scheme](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme)
