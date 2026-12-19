---
title: "A CV Builder in the Browser Without a Server, State, Templates, and PDF Export"
description: How VISTEE stores CV data in localStorage, renders many templates from one data source, crops photos, and makes PDFs through window.print().
date: 2026-12-03
thumbnail: /blog/cv-builder-di-browser-tanpa-server.webp
---

VISTEE is a CV builder I made with React. You fill in your personal details, experience, education, skills, and languages, then watch the A4 preview change live next to the form. There are no accounts and no backend for CV data. Names, contacts, and work history are processed and stored in the browser.

The consequence is that things a server usually handles (storage, data migration, photo processing, PDF generation) need an answer on the client side. Here is how that looks in the code.

## 1. One Zustand store, saved to localStorage

The whole CV lives in a single `cvData` object inside a Zustand store. Each form only calls actions like `updatePersonalInfo` or `updateExperience`, and the preview canvas subscribes to the same object. Storage uses the `persist` middleware.

```ts
{
  name: "vistee-cv-data",
  partialize: (state) => ({ cvData: state.cvData }),
  // ...merge
}
```

`partialize` makes sure only `cvData` is written to localStorage. Navigation state like `activeSection` is left out, so the tab that happens to be open is not treated as part of the document. The UI language preference (Indonesian or English) is stored separately under its own key, with a fallback to `navigator.language` if it was never chosen.

Updates are written immutably with plain spread.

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

New items get their id from `crypto.randomUUID()`, with no extra library.

## 2. Old data in the user's browser still has to be readable

Without a server, there is nowhere to run migrations. Data stored in the browser may come from an app version that did not have a certain field yet. That is why `persist` is given its own `merge` function.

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

The default values are used as the base, then the stored data overwrites them. `personalInfo` and `themeConfig` are merged one level deeper, because a spread at the `cvData` level alone would replace that whole object and the new fields would be lost. Arrays like `experiences` are taken as is from the stored data. So if a new field is ever added inside an array item, that part needs extra handling.

## 3. Zod as the source of types

The shape of the CV data is defined as a Zod schema, and the TypeScript types are derived from it.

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

That schema becomes the single source of type definitions for all the CV data.

At runtime, the guards are in the form. Ticking "still working here" clears and disables the end date, the photo input is restricted with `accept="image/*"`, and empty contact items are not rendered.

## 4. Templates, with colors and layouts separated

The look of the CV is decided by two choices. 15 theme presets (8 creative, 7 ATS-style) and 10 layouts (5 and 5). A theme preset is pure data holding colors, fonts, and section heading styles. A layout is a React component that receives `cvData`, `preset`, and `settings`.

User settings are first translated into ready-to-use values, for example spacing becomes a scale number and avatar shape becomes `border-radius`.

```ts
const SPACING_MAP: Record<ThemeConfig["spacing"], number> = {
  compact: 0.75,
  normal: 1.0,
  spacious: 1.35,
};
```

The theme panel only shows layouts from the same family as its theme. But a user can switch the theme from creative to ATS while the old layout is still stored. `CvCanvas` handles that combination at render time.

```ts
let effectiveLayout = layout;
if (preset.group === "creative" && ATS_LAYOUTS.has(layout))
  effectiveLayout = "brutal-split-sidebar";
if (preset.group === "ats" && CREATIVE_LAYOUTS.has(layout))
  effectiveLayout = "ats-traditional";
```

The choice in the store is not changed, only the rendered result is corrected. Because content is separate from presentation, switching templates does not touch the CV content at all.

## 5. Photos are processed on a canvas

The photo is read with `FileReader` into a data URL and goes into `personalInfo.photo`, with no upload anywhere. To crop it, `react-easy-crop` provides a UI with a 1:1 ratio and a zoom slider, then the resulting pixel coordinates are redrawn on a canvas element.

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

The result is a JPEG data URL that replaces the previous photo in the store.

## 6. PDF through the browser print dialog

I do not use a PDF library. The Print and Download PDF buttons both call `window.print()`.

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

The document title is temporarily changed to `CV-Nama-Lengkap` (CV-Full-Name), which browsers generally use as the file name when saving a PDF, then restored on the `afterprint` event. The difference is that the Download PDF button also opens a support modal after the print dialog closes.

CSS does the rest.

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

On screen, the canvas has a fixed size of 794 × 1123 px. To fit it into a narrow panel, the `CanvasScaler` component measures the container width with a `ResizeObserver` and applies `transform: scale()` to its wrapper, so the layout inside the canvas is still calculated at its real size.

## 7. The scope of privacy

"Without a server" here means CV data is not sent to a backend, because there is no backend to receive it. That is not the same as a page with no third-party requests, since web fonts, for example, are still loaded from Google Fonts. Local storage also means the data is tied to that browser. Switching devices or clearing site data means starting over.

## Lessons

- `partialize` creates a clear boundary between the user's document and UI state.
- Client-side storage still needs a migration strategy. `merge` with default values is the simplest form, and you need to watch how deep it merges.
- A Zod schema gives one source of types through `z.infer`.
- Separate content, theme, and layout, then correct mismatched combinations at a single render point.
- `window.print()` plus `@media print` is a PDF export path with no extra dependencies.
- Be specific about which data stays on the device and which requests still go out to third parties.

## Read also

- [Local-First Apps Without a Backend, IndexedDB, Dexie, and Encrypted Backups](/blog/aplikasi-local-first-tanpa-backend-dexie)
- [Running Code Exercises Directly in the Browser, No Execution Server](/blog/latihan-kode-di-browser-ruang-materi)
