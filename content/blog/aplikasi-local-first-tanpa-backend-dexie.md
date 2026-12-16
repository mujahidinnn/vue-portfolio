---
title: "Aplikasi Local-First Tanpa Backend: IndexedDB, Dexie, dan Backup Terenkripsi"
description: Cara saya membangun Mekar Ayu, pencatat siklus haid yang datanya tinggal di browser, mulai dari skema Dexie, logika prediksi, sampai backup JSON berkata sandi.
date: 2026-12-03
thumbnail: /blog/aplikasi-local-first-tanpa-backend-dexie.webp
---

Mekar Ayu adalah pencatat siklus haid berbentuk PWA: pengguna mencatat aliran, gejala, mood, dan catatan harian, lalu aplikasi menghitung perkiraan haid berikutnya. Datanya sangat pribadi, jadi aplikasinya berjalan tanpa akun dan tanpa server. Stack-nya React, TypeScript, Vite, dan Dexie sebagai pembungkus IndexedDB.

Tanpa backend bukan berarti tanpa pekerjaan. Migrasi skema, data turunan, backup, dan risiko data terhapus sekarang semuanya urusan kode di browser.

## 1. Skema Dexie dan migrasi di perangkat pengguna

Ada tiga tabel. `dailyLogs` memakai tanggal sebagai primary key, sehingga satu tanggal pasti satu catatan dan menyimpan cukup dengan `put`.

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

Versi 3 mengubah nilai seperti `heavy` atau `cramps` menjadi kode pendek `h` dan `cr`. Di server, migrasi seperti ini dijalankan sekali oleh saya. Di aplikasi local-first, ia berjalan di setiap perangkat saat database lama dibuka dengan kode baru. Fungsi konversinya aman dipanggil berulang, karena key yang tidak ada di tabel lama dibiarkan apa adanya:

```ts
const short = (k: string) => LEGACY_KEYS[k] ?? k;
```

Sifat itu berguna lagi saat restore backup, yang akan saya bahas di bawah.

Untuk membaca data, saya memakai `useLiveQuery` dari `dexie-react-hooks`. Komponen ikut diperbarui ketika isi tabel berubah, tanpa state management tambahan:

```ts
const cycles = useLiveQuery(() => db.cycles.toArray(), [], []);
const dailyLogs = useLiveQuery(() => db.dailyLogs.toArray(), [], []);
```

Penulisan dari editor harian diberi debounce 350 ms, dan perubahan yang masih tertunda langsung di-commit saat sheet ditutup atau tanggalnya berganti.

## 2. Siklus adalah data turunan

Pengguna tidak memasukkan "siklus". Mereka hanya mencatat hari. Tabel `cycles` dibangun ulang dari `dailyLogs` setiap kali catatan aliran berubah.

Aturan pengelompokannya: hari-hari berdarah yang berdekatan digabung menjadi satu segmen, dengan toleransi satu hari kosong (`MAX_GAP_WITHIN_PERIOD = 1`). Segmen baru dihitung sebagai haid kalau minimal ada satu hari dengan intensitas deras, sedang, atau ringan. Segmen yang isinya hanya flek dipisahkan:

```ts
for (const seg of segments) {
  if (!seg.hasTrueFlow) {
    intermenstrualSpottingDates.push(...seg.dates);
    continue;
  }

  const periodLength = differenceInCalendarDays(parseISO(seg.endDate), parseISO(seg.startDate)) + 1;
  const cycleLength = previousStart ? differenceInCalendarDays(parseISO(seg.startDate), parseISO(previousStart)) : undefined;
  // ...push ke cycles
}
```

Membangun ulang dari nol lebih sederhana daripada menambal siklus satu per satu ketika pengguna mengedit tanggal lama. Risikonya, dua rebuild bisa berjalan bertumpuk. Saya menyerialkannya dengan rantai promise:

```ts
let chain: Promise<void> = Promise.resolve();

export function syncCyclesTable(): Promise<void> {
  chain = chain.then(rebuildCyclesTable, rebuildCyclesTable);
  return chain;
}
```

`rebuildCyclesTable` dipasang di kedua cabang `then`, jadi satu kegagalan tidak memacetkan antrean. Penghapusan dan pengisian ulang tabelnya sendiri dibungkus satu transaksi.

## 3. Logika prediksi: sengaja sederhana

Prediksinya aritmetika tanggal, bukan model. Panjang siklus dan lama haid dirata-rata dari maksimal enam siklus terakhir, dengan nilai awal 28 dan 5 hari kalau belum ada data.

```ts
const avgCycleLength = Math.round(average(recentCycleLengths) ?? DEFAULT_CYCLE_LENGTH);

const predictedNextPeriodStart = lastPeriodStart ? format(addDays(parseISO(lastPeriodStart), avgCycleLength), 'yyyy-MM-dd') : null;

const ovulationDate = predictedNextPeriodStart ? format(addDays(parseISO(predictedNextPeriodStart), -14), 'yyyy-MM-dd') : null;
const fertileWindowStart = ovulationDate ? format(addDays(parseISO(ovulationDate), -5), 'yyyy-MM-dd') : null;
const fertileWindowEnd = ovulationDate;
```

Jadi perkiraan ovulasi adalah 14 hari sebelum perkiraan haid berikutnya, dan jendela subur dimulai lima hari sebelumnya. Ini estimasi kalender, bukan pengukuran apa pun dari tubuh.

Fungsi `computeCycleStats` juga menghasilkan penanda berbasis ambang, misalnya siklus di bawah 21 atau di atas 35 hari pada dua siklus terakhir, selisih antarsiklus lebih dari 7 hari, haid lebih dari 8 hari, atau lebih dari 90 hari sejak haid terakhir dimulai. Penanda ini hanya aturan di kode, bukan diagnosis.

Fungsinya murni: menerima `cycles`, `dailyLogs`, dan tanggal hari ini sebagai parameter, tanpa menyentuh database. Di React ia cukup dibungkus `useMemo`.

## 4. Backup, karena tidak ada salinan di server

Kalau pengguna menghapus data situs di browser, riwayatnya ikut hilang. Aplikasi meminta penyimpanan persisten lewat `navigator.storage.persist()`, tetapi browser boleh menolak, dan itu tidak melindungi dari penghapusan manual. Maka backup adalah fitur inti.

Isi backup-nya adalah tabel `cycles` dan `dailyLogs` dalam JSON, ditambah penanda aplikasi, versi, dan waktu ekspor. Kata sandi bersifat opsional. Kalau diisi, payload dienkripsi dengan Web Crypto API, tanpa library tambahan:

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

Salt 16 byte dan IV 12 byte dibuat acak untuk setiap ekspor. Jumlah iterasi ikut disimpan di file, dan dekripsi membaca angka dari file itu. Kalau nanti konstantanya saya naikkan, backup lama tetap bisa dibuka. Tidak ada jalur pemulihan: lupa kata sandi berarti file itu tidak bisa dibuka.

Selain diunduh, backup bisa dibagikan lewat Web Share API. Untuk jalur ini file dikirim sebagai `.txt` bertipe `text/plain`, dan kalau berbagi file tidak didukung, kode jatuh ke unduhan biasa.

Restore bersifat mengganti, bukan menggabungkan, dan UI meminta konfirmasi dulu:

```ts
await db.transaction('rw', [db.cycles, db.dailyLogs], async () => {
  await db.cycles.clear();
  await db.dailyLogs.clear();
  if (data.cycles.length) await db.cycles.bulkAdd(data.cycles.map(({ id: _id, ...rest }: { id?: number }) => rest));
  if (data.dailyLogs.length) await db.dailyLogs.bulkAdd(data.dailyLogs.map(shortenLogKeys));
});
```

Karena `clear` dan `bulkAdd` berada dalam satu transaksi, impor yang gagal di tengah tidak meninggalkan database kosong. `shortenLogKeys` membuat backup dengan key format lama ikut dikonversi. Validasinya masih minim: hanya memastikan `cycles` dan `dailyLogs` berupa array. Isi tiap baris dan nomor versi belum diperiksa.

Ada juga ekspor PDF, Excel, dan ringkasan WhatsApp. Ketiganya untuk dibaca, tidak bisa dipakai restore, dan tidak terenkripsi. Ringkasan WhatsApp disusun menjadi URL `wa.me`, jadi begitu tombolnya ditekan, teks itu keluar dari perangkat menuju layanan pihak ketiga atas tindakan pengguna sendiri.

## 5. Offline lewat PWA

`vite-plugin-pwa` melakukan precache aset aplikasi. Library ekspor sengaja dikeluarkan dari precache dan di-`import()` hanya saat tombol PDF atau Excel ditekan:

```ts
const { generateMedicalReportPDF } = await import('../../lib/export/pdf');
```

Chunk tersebut lalu disimpan dengan strategi `CacheFirst`. Konsekuensinya, instalasi awal lebih ringan, tetapi ekspor PDF atau Excel pertama kali masih butuh koneksi. Pembaruan service worker memakai `registerType: 'prompt'`, sehingga pengguna yang menentukan kapan versi baru diterapkan.

## Pelajaran

- Simpan input mentah pengguna sebagai sumber kebenaran, lalu bangun data turunan darinya.
- Migrasi IndexedDB berjalan di perangkat orang lain. Buat konversinya aman diulang, dan pakai juga di jalur restore.
- Tanpa server, backup dan restore adalah bagian dari produk, bukan pelengkap.
- Web Crypto sudah cukup untuk backup berkata sandi. Simpan parameter KDF di dalam file.
- "Data tersimpan lokal" berhenti berlaku pada file yang diekspor. Jelaskan mana yang terenkripsi dan mana yang tidak.

## Baca juga

- [Blog Markdown di Vue dengan vite-ssg](/blog/blog-markdown-vue-vite-ssg)
- [CV builder di browser tanpa server](/blog/cv-builder-di-browser-tanpa-server)
