---
title: "Sakifi, Building a Sharia Finance Reference Platform with React"
description: The structure of Sakifi, from typed data models for articles and citations, client-side search, and calculators to a printable document generator.
date: 2026-12-03
thumbnail: /blog/sakifi-platform-referensi-syariah.webp
---

Sakifi is a Sharia finance reference platform, with educational articles, transaction guides, zakat and faraidh calculators, and a contract document generator. The app is a single-page app built with React, TypeScript, Vite, React Router, and Tailwind CSS. Its content is stored as TypeScript data in the `src/mocks` folder.

In this post I go through the technical side, including what the code actually calculates.

## 1. Content as typed data

Because the content lives in the repo, TypeScript types act as the schema. A citation has its own shape and is reused by articles, transactions, and contract templates.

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

The `ShariaCitation` component maps `type` to a label, icon, and color through `Record<CitationType, ...>`. If a new citation type is added to the union someday, TypeScript will demand its configuration. The same pattern is used for the statuses in the transaction guide (`halal`, `haram`, `syubhat`, `makruh`), which are shown as cards that can be filtered and opened.

## 2. Search and article rendering

The router is small, with one layout containing the home page, articles, article detail (`articles/:slug`), transactions, calculator, and contracts. Article search is just a client-side `filter`, matching chapter, title, summary, and tags.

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

Article content does not use a Markdown parser. A `renderContent` function splits the text on blank lines, then guesses the block type. A block starting with a number or a `-` becomes a list, a short paragraph that starts with a capital letter or ends with a colon becomes a subheading, and the rest are regular paragraphs with support for `**bold**`. It is simple, but whoever writes the content has to know the guessing rules.

Related articles are picked from articles in the same chapter or sharing at least one tag, limited to three.

## 3. Calculators

The calculator page has three tabs. Zakat Mal is a three-step wizard, namely enter assets, enter debts, view the result. All inputs are stored as strings, then parsed at calculation time with a fallback of zero. Derived values are not kept in state, they are just recalculated on every render.

```ts
const netAssets = totalAssets - totalDebts;
const isEligible = netAssets >= nisabGold;
const zakatAmount = isEligible ? netAssets * 0.025 : 0;
```

`nisabGold` is 85 times the gold price per gram. The gold price is entered by the user, with an initial value of Rp1.100.000. Silver is valued at the gold price divided by 88. If the result is below the nisab, the UI shows a progress bar with the percentage toward the nisab.

The Zakat Profesi tab subtracts expenses from monthly income, multiplies it by 12, compares it with the same nisab, then takes 2.5%.

The Faraidh tab calculates the estate minus debts, gives fixed fractions to the spouse, mother, and father, then divides the remainder among the children with a weight of 2 for a son and 1 for a daughter.

```ts
if (sons > 0 || daughters > 0) {
  const maleUnits = sons * 2 + daughters;
  const perUnit = remaining / maleUnits;
  // ...
}
```

The scope is limited to the heirs in that form, and if there are no children, the remaining estate does not appear as a row in the table. The page itself states that the result is an estimate and recommends consultation for complex cases.

## 4. A document generator from field definitions

Each contract template (Mudharabah, Murabahah, Musyarakah, Ijarah, Wakalah) is an object containing a list of fields and the legal basis.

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

A single `FormField` component renders an input according to `type`, and the values are stored in a `Record<string, string>`. The document preview reads the same state, so it changes as the user types. The progress bar above the form counts how many fields are filled, including how many are required. Switching templates clears the values so entries from the previous contract do not carry over.

## 5. Printing without a PDF library

The Print button only calls `window.print()`. The real work is in CSS, where navigation, footer, and form get `print:hidden`, and the document area is released from the scroll boundary.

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

Without lifting `max-height`, a scrollable preview area risks being cut off when printed. A zero `@page` margin is used to suppress the browser's automatic header and footer, and the paper spacing is replaced by `padding: 20mm` on the document itself.

## Lessons

- For content that lives in a repo, TypeScript types already make a useful schema.
- Values that can be derived from input do not need to be stored in state.
- A form driven by field definitions makes adding a template mostly a matter of adding data.
- A homemade text renderer is light, but its guessing rules are a limit you have to remember.
- In a calculator, show the breakdown of the numbers and tell users the result is an estimate.
- `window.print()` plus print CSS can be enough for simple document needs.

## Read also

- [Mojepict, editing images in the browser](/blog/mojepict-olah-gambar-di-browser)
- [A map of skills and projects](/blog/peta-keahlian-dan-proyek)
