---
title: "Local-First App Without a Backend, IndexedDB, Dexie, and Encrypted Backup"
description: How I built Mekar Ayu, a menstrual cycle tracker whose data stays in the browser, from the Dexie schema and prediction logic to a password-protected JSON backup.
date: 2026-12-03
thumbnail: /blog/aplikasi-local-first-tanpa-backend-dexie.webp
---

Mekar Ayu is a menstrual cycle tracker built as a PWA. Users record flow, symptoms, mood, and daily notes, and the app calculates the expected next period. The data is very personal, so the app runs without accounts and without a server. The stack is React, TypeScript, Vite, and Dexie as a wrapper around IndexedDB.

No backend doesn't mean no work. Schema migrations, derived data, backups, and the risk of data being wiped are now all code concerns in the browser.

## 1. Dexie schema and migrations on the user's device

There are three tables. `dailyLogs` uses the date as its primary key, so one date is always one record and saving only takes a `put`.

```ts
this.version(1).stores({
  cycles: '++id, startDate, endDate',
  dailyLogs: 'date, flowIntensity, updatedAt',
});
this.version(2).stores({
  cycles: '++id, startDate, endDate',
  dailyLogs: 'date, flowIntensity, updatedAt',
  settings: 'key',
});
this.version(3).stores({}).upgrade((tx) => tx.table('dailyLogs').toCollection().modify(shortenLogKeys));
```

Version 3 turns values like `heavy` or `cramps` into the short codes `h` and `cr`. On a server, a migration like this is run once by me. In a local-first app, it runs on every device when an old database is opened with the new code. The conversion function is safe to call repeatedly, because keys that aren't in the old table are left as they are.

```ts
const short = (k: string) => LEGACY_KEYS[k] ?? k;
```

That property is useful again when restoring a backup, which I cover below.

To read data, I use `useLiveQuery` from `dexie-react-hooks`. Components update when the table contents change, with no extra state management.

```ts
const cycles = useLiveQuery(() => db.cycles.toArray(), [], []);
const dailyLogs = useLiveQuery(() => db.dailyLogs.toArray(), [], []);
```

Writes from the daily editor are debounced by 350 ms, and changes still pending are committed immediately when the sheet closes or the date changes.

## 2. Cycles are derived data

Users don't enter a "cycle". They only record days. The `cycles` table is rebuilt from `dailyLogs` every time a flow record changes.

The grouping rules. Adjacent bleeding days are merged into one segment, with a tolerance of one empty day (`MAX_GAP_WITHIN_PERIOD = 1`). A new segment counts as a period if it has at least one day with heavy, medium, or light intensity. A segment that only contains spotting is set apart.

```ts
for (const seg of segments) {
  if (!seg.hasTrueFlow) {
    intermenstrualSpottingDates.push(...seg.dates);
    continue;
  }

  const periodLength = differenceInCalendarDays(parseISO(seg.endDate), parseISO(seg.startDate)) + 1;
  const cycleLength = previousStart ? differenceInCalendarDays(parseISO(seg.startDate), parseISO(previousStart)) : undefined;
  // ...push to cycles
}
```

Rebuilding from scratch is simpler than patching cycles one by one when a user edits an old date. The risk is that two rebuilds can run on top of each other. I serialize them with a promise chain.

```ts
let chain: Promise<void> = Promise.resolve();

export function syncCyclesTable(): Promise<void> {
  chain = chain.then(rebuildCyclesTable, rebuildCyclesTable);
  return chain;
}
```

`rebuildCyclesTable` is attached to both branches of `then`, so one failure doesn't jam the queue. The clearing and refilling of the table itself is wrapped in one transaction.

## 3. Prediction logic, deliberately simple

The prediction is date arithmetic, not a model. Cycle length and period length are averaged from at most the last six cycles, with starting values of 28 and 5 days when there is no data yet.

```ts
const avgCycleLength = Math.round(average(recentCycleLengths) ?? DEFAULT_CYCLE_LENGTH);

const predictedNextPeriodStart = lastPeriodStart ? format(addDays(parseISO(lastPeriodStart), avgCycleLength), 'yyyy-MM-dd') : null;

const ovulationDate = predictedNextPeriodStart ? format(addDays(parseISO(predictedNextPeriodStart), -14), 'yyyy-MM-dd') : null;
const fertileWindowStart = ovulationDate ? format(addDays(parseISO(ovulationDate), -5), 'yyyy-MM-dd') : null;
const fertileWindowEnd = ovulationDate;
```

So the estimated ovulation is 14 days before the expected next period, and the fertile window starts five days earlier. This is a calendar estimate, not a measurement of anything in the body.

The `computeCycleStats` function also produces threshold-based flags, for example a cycle under 21 or over 35 days in the last two cycles, a difference of more than 7 days between cycles, a period longer than 8 days, or more than 90 days since the last period began. These flags are only rules in code, not a diagnosis.

The function is pure. It takes `cycles`, `dailyLogs`, and today's date as parameters, without touching the database. In React it is simply wrapped in `useMemo`.

## 4. Backup, because there is no copy on a server

If a user clears site data in the browser, the history goes with it. The app requests persistent storage through `navigator.storage.persist()`, but the browser may refuse, and it doesn't protect against manual deletion. So backup is a core feature.

The backup contains the `cycles` and `dailyLogs` tables as JSON, plus an app marker, a version, and the export time. A password is optional. If one is set, the payload is encrypted with the Web Crypto API, with no extra library.

```ts
const PBKDF2_ITERATIONS = 210_000;

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}
```

A 16-byte salt and a 12-byte IV are generated randomly for every export. The iteration count is stored in the file, and decryption reads the number from that file. If I raise the constant later, old backups can still be opened. There is no recovery path. Forgetting the password means the file can't be opened.

Besides downloading, a backup can be shared through the Web Share API. On this path the file is sent as a `.txt` of type `text/plain`, and if sharing files isn't supported, the code falls back to a normal download.

Restore replaces instead of merging, and the UI asks for confirmation first.

```ts
await db.transaction('rw', [db.cycles, db.dailyLogs], async () => {
  await db.cycles.clear();
  await db.dailyLogs.clear();
  if (data.cycles.length) await db.cycles.bulkAdd(data.cycles.map(({ id: _id, ...rest }: { id?: number }) => rest));
  if (data.dailyLogs.length) await db.dailyLogs.bulkAdd(data.dailyLogs.map(shortenLogKeys));
});
```

Because `clear` and `bulkAdd` are in one transaction, an import that fails midway doesn't leave the database empty. `shortenLogKeys` makes a backup with old-format keys get converted too. Before importing, the app checks that `cycles` and `dailyLogs` are arrays.

There are also exports to PDF, Excel, and a WhatsApp summary. All three are for reading, can't be used for restore, and are not encrypted. The WhatsApp summary is built into a `wa.me` URL, so once the button is pressed, that text leaves the device for a third-party service through the user's own action.

## 5. Offline through PWA

`vite-plugin-pwa` precaches the app assets. The export libraries are deliberately kept out of the precache and loaded with `import()` only when the PDF or Excel button is pressed.

```ts
const { generateMedicalReportPDF } = await import('../../lib/export/pdf');
```

That chunk is then stored with a `CacheFirst` strategy. The consequence is a lighter initial install, but the first PDF or Excel export still needs a connection. Service worker updates use `registerType: 'prompt'`, so the user decides when the new version gets applied.

## Lessons

- Store the user's raw input as the source of truth, then build derived data from it.
- IndexedDB migrations run on other people's devices. Make the conversion safe to repeat, and use it on the restore path too.
- Without a server, backup and restore are part of the product, not an add-on.
- Web Crypto is enough for a password-protected backup. Store the KDF parameters inside the file.
- "Data is stored locally" stops being true for exported files. Explain which ones are encrypted and which are not.

## Read also

- [Markdown Blog in Vue with vite-ssg](/blog/blog-markdown-vue-vite-ssg)
- [A CV builder in the browser without a server](/blog/cv-builder-di-browser-tanpa-server)
