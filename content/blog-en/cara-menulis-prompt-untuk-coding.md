---
title: "How to Write Prompts for AI Like an Engineer"
description: Give context, constraints, and a definition of done so the AI's answer can be tested right away.
date: 2026-12-16
thumbnail: /blog/cara-menulis-prompt-untuk-coding.webp
---
In this tutorial you will learn how to structure a prompt for an AI coding assistant so the answer fits your project and can be tested right away. The key isn't a magic sentence. A good prompt is like a good work ticket. Someone who has never seen your project can do it without asking again.

The AI only knows what's in the conversation and the files it can read. Everything you don't mention gets guessed, and those guesses are usually what makes the result miss.

## Prerequisites

- Access to an AI assistant, whether a chat, an editor extension, or an agent in the terminal.
- A project with Git, so changes can be inspected and undone.
- One real task, meaning a bug, a small feature, or a refactor.

## Preparation, a safe point and a check

```bash
git status
git switch -c coba/bantuan-ai
npm test
```

Start from a clean working tree on a separate branch, so `git diff` only shows changes from this task. Also note the commands used to check the result, such as tests, typecheck, or build. Those commands go into the prompt later.

## 1. Write the goal and the reason

```text
Kurang: Buatkan fungsi export CSV.

Lebih jelas: Tambahkan export CSV pada halaman laporan. File-nya akan dibuka
staf keuangan di spreadsheet untuk dicocokkan dengan mutasi bank.
```

A reason helps the AI make decisions you didn't mention. From the second sentence, it can infer that numbers must stay readable as numbers and the date format must be consistent. Without that, all it knows is that you want a file.

## 2. Give specific context

```text
Stack: React 19, TypeScript, Vite, TanStack Table.
File terkait: src/pages/Laporan.tsx dan src/lib/format.ts.
Data berasal dari hook useLaporan, bentuknya: { tanggal: string; nominal: number; catatan: string }[]
```

State the main library versions, the file locations, and the shape of the data. Versions matter because the API can differ between major versions. If the tool can read the repository, just point to the files. If it's only a chat, paste the relevant part of the code, not the whole project. Too much unrelated context makes the important part get buried.

## 3. Include evidence, not a summary

For a bug, paste the full error message along with the steps to reproduce it.

```text
Langkah: buka /laporan, pilih rentang tanggal kosong, klik "Export".
Diharapkan: muncul pesan "tidak ada data".
Yang terjadi: halaman putih. Di console:
TypeError: Cannot read properties of undefined (reading 'tanggal')
    at buatCsv (csv.ts:12:31)
```

The sentence "the export errors" opens up dozens of possibilities. A stack trace and reproduction steps narrow it down to a few lines of code. Also say what you've already tried, so the same suggestion isn't repeated.

## 4. Set constraints

```text
- Jangan tambah dependensi baru.
- Jangan ubah bentuk respons API.
- Ubah hanya file yang perlu untuk fitur ini.
- Ikuti cara penanganan error yang sudah ada di src/lib.
```

Without constraints, the AI might install a library, tidy up files you didn't ask about, or replace a pattern the team agreed on. If a constraint has a reason, write that down too, for example "don't change the API response because other apps use it". A reason lets the constraint be applied correctly in cases you didn't think of.

Say what you want, not only what's forbidden. "Write a separate function in src/lib/csv.ts" is easier to follow than "don't make a mess".

## 5. Define done

```text
Selesai jika:
- Kolom berurutan: tanggal, nominal, catatan.
- Catatan yang berisi koma, tanda kutip, atau baris baru tetap dalam satu sel.
- Data kosong menghasilkan file berisi header saja.
- npm run typecheck dan npm test lolos.
```

Criteria you can check turn "looks right" into "proven right". Example inputs and outputs are even stronger.

```ts
buatCsv([{ tanggal: "2026-01-05", nominal: 15000, catatan: 'kopi, "susu"' }]);
// expected result
// tanggal,nominal,catatan
// 2026-01-05,15000,"kopi, ""susu"""
```

One example like this explains the escape rules without a long paragraph, and can be turned into a test right away.

## 6. Ask for a plan before code

For work that touches many files, split it into two stages.

```text
Baca file terkait dulu. Jangan ubah kode.
Jelaskan penyebab yang kamu temukan, file yang akan diubah, dan urutan
langkahnya. Jika ada informasi yang kurang, tanyakan.
```

Correcting a plan is much cheaper than correcting hundreds of lines of code. Once the plan makes sense, ask for the implementation one step at a time. The sentence "if anything is missing, ask" leaves room to ask instead of guess.

## Final version, a full template

Save this template and fill it in for each task.

```text
TUJUAN
Tambahkan export CSV pada halaman laporan untuk dicocokkan staf keuangan
dengan mutasi bank.

KONTEKS
React 19, TypeScript, Vite. File: src/pages/Laporan.tsx, src/lib/format.ts.
Data dari useLaporan: { tanggal: string; nominal: number; catatan: string }[]

BATASAN
Tanpa dependensi baru. Jangan ubah respons API.
Logika CSV di src/lib/csv.ts.

SELESAI JIKA
- Kolom: tanggal, nominal, catatan.
- Koma, kutip, dan baris baru pada catatan ter-escape.
- Ada test untuk data kosong dan karakter khusus.
- npm run typecheck dan npm test lolos.

CARA KERJA
Sampaikan rencana singkat dulu dan tunggu persetujuan.
```

Not every task needs every section. Renaming a variable takes one sentence. The bigger the risk and the more decisions involved, the fuller the prompt should be.

## Save the rules you repeat

If you type the same constraints over and over, move them into the project instruction file. Claude Code reads `CLAUDE.md`, and other tools have similar mechanisms.

```markdown
# Aturan proyek
- Package manager: npm.
- Sebelum selesai: npm run typecheck && npm test.
- Jangan menambah dependensi tanpa bertanya.
- Komponen di src/components, logika murni di src/lib.
```

Keep it short and concrete. Rules that a tool can enforce, like code formatting, are better left to a formatter or linter.

## Check the result

```bash
git diff --stat
git diff
npm run typecheck
npm test
```

`--stat` shows which files changed, so changes outside the scope are visible right away. Then read the diff. Check whether the tests actually test behavior, or were loosened so they pass. Look up package and function names you don't recognize in the official documentation before installing them. Don't paste passwords, tokens, or personal data into a prompt.

## Common problems

**The answer is too generic.** The context is lacking. Add files, versions, and the error message.

**It changes too much.** Write down the scope. Which files may change and what must be left alone.

**It uses an API that doesn't exist.** State the library version, paste a piece of the documentation, and let typecheck verify it.

**It keeps going around the same fix.** Start a new conversation. Summarize what's already known, what's been tried, and the results.

**It only patches the symptom.** Ask for an explanation of the root cause and a failing test before the fix.

## Summary

Write the goal along with its reason, give context and evidence, set constraints, then define done with something you can run. For big tasks ask for a plan first, and always read the diff. This skill also makes your tickets and pull request descriptions clearer for fellow humans.

## References

- [Anthropic, Prompt engineering overview](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview)
- [Claude Code, Memory and CLAUDE.md](https://code.claude.com/docs/en/memory)
- [OpenAI, Prompt engineering](https://developers.openai.com/api/docs/guides/prompt-engineering)
- [GitHub Docs, Prompt engineering for Copilot Chat](https://docs.github.com/en/copilot/concepts/prompting/prompt-engineering)
