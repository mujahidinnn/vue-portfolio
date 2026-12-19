---
title: "From Figma to Code with Tailwind CSS"
description: How to read a design in Figma and translate it into a responsive page with Tailwind CSS v4, from color tokens to button states
date: 2026-12-16
thumbnail: /blog/figma-ke-kode-tailwind.webp
---

Turning a Figma design into code often feels like guessing. What is the spacing, which color is it, what happens on a small screen. The result looks similar, but something always ends up off.

The key is to read the design systematically. In this tutorial we will make a simple class card design in Figma, then turn it into a page with Tailwind CSS v4, one design decision at a time.

## Goals

- read sizes, spacing, colors, and typography from Figma
- turn design values into design tokens in Tailwind
- translate auto layout into flexbox
- build a responsive layout with hover and focus states

## Preparation

- a Figma account (the free plan is enough for this exercise)
- Node.js 20.19 or higher, or 22.12 or higher
- a code editor, ideally with the Tailwind CSS IntelliSense extension
- HTML and CSS basics

## 1. Create the design in Figma

If you already have a design from a designer, jump straight to Step 2. For practice, create a new file and put this together.

1. Press `F` and make a frame 360 wide for the card. Name it `Class Card`.
2. Press `Shift + A` to enable vertical auto layout.
3. Add a cover image with a 16:9 ratio.
4. Below it, create a vertical auto layout frame with padding 24 and gap 12.
5. Fill it with a "Beginner" label, a title, a description, then a row containing the price and an "Enroll" button.

Use the following values so the result stays consistent.

| Element | Value |
| --- | --- |
| Card radius | 16 |
| Primary color | #2563EB |
| Primary color on hover | #1D4ED8 |
| Title text | #0F172A, Inter Bold 20, line height 28 |
| Description text | #475569, Inter Regular 14, line height 24 |
| Page background | #F1F5F9 |
| Button padding | 16 horizontal, 8 vertical |

## 2. Read the design

Before writing code, click each layer and look at the right panel. If you have access to Dev Mode, the information is more complete, but the regular design panel is enough for what we need.

Note four things.

- **Colors** that repeat
- **Typography**, meaning font, size, weight, and line height
- **Spacing**. The padding and gap from auto layout
- **Sizing behavior**, meaning whether an element is Hug, Fill, or Fixed

Hold the `Alt` key (or `Option` on a Mac) while hovering over another element to see the distance between the two.

Sizing behavior is the one most often skipped. **Hug** means following the content, and its equivalent is the default behavior of an element. **Fill** means filling the remaining space, which maps to `w-full` or `flex-1`. **Fixed** means the size is constant, but be careful using it on the web. A card that is 360 wide is better left to follow the grid column, so it does not overflow on narrow screens.

## 3. Install Tailwind CSS v4

```bash
mkdir kartu-kelas
cd kartu-kelas
npm init -y
npm pkg set type=module scripts.dev=vite scripts.build="vite build"
npm install -D vite tailwindcss @tailwindcss/vite
mkdir src
```

Create `vite.config.js`.

```js
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
});
```

In Tailwind v4 you no longer need `tailwind.config.js` or a PostCSS configuration for a case like this. The Vite plugin and a single `@import 'tailwindcss'` line in the CSS are enough. Tailwind scans the project files and only generates the classes that are actually used.

## 4. Move colors and fonts into tokens

Create `src/style.css`.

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

Every variable inside `@theme` automatically generates utilities. `--color-utama` gives you `bg-utama`, `text-utama`, and `outline-utama`. `--radius-kartu` becomes `rounded-kartu`, and `--shadow-kartu` becomes `shadow-kartu`.

Name tokens by their role, not their value. If the primary color turns green tomorrow, you only change one line, and the name `utama` still makes sense. If the designer uses Variables or Styles in Figma, match the names so you both speak the same language.

## 5. Understand the spacing scale

In Tailwind, one spacing unit equals `0.25rem`, or 4px at the default browser setting. So values from Figma just need to be divided by four.

| Figma | Tailwind |
| --- | --- |
| padding 24 | `p-6` |
| gap 12 | `gap-3` |
| button padding 16 x 8 | `px-4 py-2` |
| text 14 | `text-sm` |
| text 20 | `text-xl` |
| radius 8 | `rounded-lg` |
| line height 24 | `leading-6` |

If there is an odd value like 23 or 13, ask the designer first. Often it is just an accidental shift. The `p-[23px]` syntax is available, but use it only when the value is intentional.

## 6. Translate auto layout

The equivalents are simple.

| Figma | CSS / Tailwind |
| --- | --- |
| Vertical auto layout | `flex flex-col` |
| Horizontal auto layout | `flex` |
| Gap | `gap-*` |
| Padding | `p-*`, `px-*`, `py-*` |
| Automatic spacing between items | `justify-between` |
| Center alignment | `items-center` |

Here is the card body.

```html
<div class="flex flex-1 flex-col gap-3 p-6">
```

The "Beginner" label is Hug. Inside a flex column, children stretch by default, so we add `self-start` to make its width follow the text. The price row uses `mt-auto` so it always sticks to the bottom, which keeps several cards with different description lengths aligned.

## 7. Images and typography

```html
<img
  src="https://picsum.photos/seed/kelas/640/360"
  alt="Cover of the interface design class"
  width="640"
  height="360"
  class="aspect-video w-full object-cover"
/>
```

`aspect-video` keeps the 16:9 ratio, and `object-cover` crops the image without squashing it. The `width` and `height` attributes help the browser reserve space so the layout does not jump when the image finishes loading. We take an image twice the width of the design so it stays sharp on high resolution screens.

Use tags that match their meaning. `article` for the card, `h2` for the title, and `a` for a button that takes the user to another page.

## 8. States and responsiveness

A static design rarely shows every state. Ask for, or decide on, hover, focus, and disabled yourself. For our button.

```html
class="rounded-lg bg-utama px-4 py-2 text-sm font-semibold text-white transition-colors
       hover:bg-utama-gelap focus-visible:outline-2 focus-visible:outline-offset-2
       focus-visible:outline-utama"
```

`focus-visible` gives a focus outline to keyboard users without bothering mouse users.

For responsiveness, Tailwind takes a mobile first approach. Classes without a prefix apply at every size, while a prefix applies from a certain width and up.

```html
<main class="mx-auto grid max-w-5xl gap-6 md:grid-cols-2 lg:grid-cols-3">
```

One column on phones, two columns from 768px, and three columns from 1024px.

## 9. Compare the result

Run `npm run dev`, open the address that appears, then duplicate the `article` block three times. Export the frame from Figma as a PNG and place it next to the browser. Use responsive mode in DevTools at a width of 360px. Check in order, which is spacing, typography, colors, and only then the shadow details.

## Full Code

`vite.config.js` and `src/style.css` are the same as in Step 3 and Step 4. Here is `index.html`.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Class Card</title>
  <link rel="stylesheet" href="/src/style.css" />
</head>
<body class="min-h-screen bg-latar p-4 font-sans text-tinta md:p-10">
  <main class="mx-auto grid max-w-5xl gap-6 md:grid-cols-2 lg:grid-cols-3">
    <article class="flex flex-col overflow-hidden rounded-kartu bg-white shadow-kartu">
      <img
        src="https://picsum.photos/seed/kelas/640/360"
        alt="Cover of the interface design class"
        width="640"
        height="360"
        class="aspect-video w-full object-cover"
      />
      <div class="flex flex-1 flex-col gap-3 p-6">
        <span class="self-start rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-utama">
          Beginner
        </span>
        <h2 class="text-xl font-bold leading-7">Interface Design Basics</h2>
        <p class="text-sm leading-6 text-redup">
          Learn layout, color, and typography through a short exercise every week.
        </p>
        <div class="mt-auto flex items-center justify-between pt-3">
          <p class="text-lg font-bold">Rp150.000</p>
          <a
            href="#"
            class="rounded-lg bg-utama px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-utama-gelap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-utama"
          >
            Enroll
          </a>
        </div>
      </div>
    </article>
  </main>
</body>
</html>
```

## Common Errors

**Tailwind classes have no effect at all**
Make sure `style.css` is linked in the HTML and the `tailwindcss()` plugin is registered in `vite.config.js`.

**Following an old tutorial and `npx tailwindcss init` fails**
That command belongs to v3. In v4 the theme configuration is written in CSS with `@theme`.

**Dynamic classes do not show up**
Tailwind reads files as text, so `bg-${warna}-500` is not detected. Write the class name out in full.

**The font looks different from Figma**
The font has not loaded or the weight is not available. Check the Network tab and make sure weights 400, 600, and 700 are requested. The `@import url(...)` line for the font must be at the very top.

**Sizes are slightly off**
Check the line height. Figma and the browser use the value you give them, so do not rely on defaults.

## Summary

The flow is to read, turn values into tokens, build the layout, then complete the states and responsiveness. A design tells you how it looks at one size, while our job as developers is to keep it comfortable at every size and usable by everyone.

Happy trying, I hope this is useful.

## References

- [Installing Tailwind CSS with Vite](https://tailwindcss.com/docs/installation/using-vite)
- [Theme variables](https://tailwindcss.com/docs/theme)
- [Responsive design](https://tailwindcss.com/docs/responsive-design)
- [Figma Help Center](https://help.figma.com/)
- [Vite guide](https://vite.dev/guide/)
