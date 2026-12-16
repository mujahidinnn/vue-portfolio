---
title: "Asisten AI Read-Only, Menjawab Pakai Izin User, Tidak Pernah Mengubah Data"
description: Cara saya membangun asisten AI di dashboard inventory StockDesk yang hanya membaca data lewat sesi user sendiri dan menautkan ke halaman yang tepat.
date: 2026-12-01
thumbnail: /blog/asisten-ai-read-only-izin-user.webp
---

Di StockDesk, aplikasi manajemen gudang yang saya bangun, ada banyak halaman, yaitu penerimaan barang, putaway, pick list, transfer, stock opname, valuasi. Pertanyaan sehari-hari seperti "stok SKU ini di gudang mana saja?" atau "ada berapa sales order yang masih open minggu ini?" sebenarnya bisa dijawab, tapi user harus tahu halaman mana yang dibuka dan filter apa yang dipasang.

Saya menambahkan prompt bar di Dashboard yang bisa ditanya dengan bahasa biasa. Syarat yang saya pasang dari awal ada dua. Asisten **tidak boleh melihat data yang tidak boleh dilihat user**, dan asisten **tidak boleh mengubah apa pun**. Stok di StockDesk hanya berubah lewat ledger yang tidak bisa diedit, dan saya tidak mau ada jalan pintas lewat AI.

## Arsitekturnya

```
Prompt bar (React)
   │  POST + JWT user
   ▼
Edge Function ai-command (Supabase)
   │  function calling
   ▼
Gemini  ◄──►  read tools  ──►  Postgres (client dengan JWT user, RLS berlaku)
   │
   ▼
Jawaban: teks + tombol navigasi + pilihan
```

Semua logika ada di satu Edge Function, `ai-command`. Model tidak pernah menyentuh database secara langsung. Ia hanya bisa meminta salah satu *tool* dari katalog, lalu Edge Function yang menjalankan query-nya. Hasilnya dikirim balik ke model, dan loop berlanjut sampai model menjawab dengan teks.

## 1. Query memakai JWT user, bukan service role

Ini bagian terpenting. Edge Function membuat dua client Supabase. Satu dengan service role untuk urusan internal (menyimpan riwayat chat), dan satu lagi yang meneruskan header `Authorization` dari browser.

```ts
const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
  global: { headers: { Authorization: authHeader } },
});
const { data: { user: caller } } = await callerClient.auth.getUser();
if (!caller) return jsonResponse({ error: "Invalid session" }, 401);

// ...
runReadTool: (name, args) => runReadTool(callerClient, name, args),
```

Semua read tool menerima `callerClient`. Artinya setiap query lewat Row Level Security yang sama dengan halaman biasa. Contohnya, data harga di StockDesk ada di tabel terpisah yang tidak bisa dibaca role Warehouse Worker. Kalau Worker bertanya nilai aset, tool `overview` memanggil RPC `dashboard_summary` dengan sesinya sendiri, dan angka uangnya memang tidak ikut keluar. Saya tidak perlu menulis ulang aturan izin di kode AI, karena aturannya sudah ada di Postgres.

## 2. Katalog tool yang hanya membaca

Tool didefinisikan sekali di `_shared/aiCatalog.ts` dengan skema Zod. File ini dipakai bersama oleh Edge Function dan browser. Tiap tool punya `feature`, yaitu fitur yang harus bisa dibaca user sebelum tool itu diberikan ke model.

```ts
export const AI_TOOLS: AiTool[] = [
  tool("find_skus", "master-product", "Search SKUs by code, barcode or product name...", { query: z.string().min(1) }),
  tool("stock_levels", null, "Stock per SKU and warehouse: on hand, reserved, available...", {
    sku_id: id.optional(), warehouse_id: id.optional(),
  }),
  tool("sales_orders", "pick-list", "Sales orders filtered by status and order date range.", {
    status: z.enum(["open", "allocated", "picking", /* ... */]).optional(), ...range,
  }),
  tool("navigate", null, "Return a button that opens an app page...", {
    page: z.enum(Object.keys(NAV) as [string, ...string[]]), label: z.string().min(1).max(80),
  }),
  // ...
];
```

Sebelum memanggil model, Edge Function mengecek izin user per fitur lewat RPC `has_permission`, lalu menyaring daftar tool.

```ts
await Promise.all(features.map(async (f) => {
  const { data } = await callerClient.rpc("has_permission", { p_feature_key: f, p_action: "read" });
  if (data === true) readable.add(f);
}));
const tools = AI_TOOLS.filter((t) => !t.feature || readable.has(t.feature));
```

Jadi model bahkan tidak tahu ada tool `goods_receipts` kalau user tidak punya akses ke penerimaan barang. Skema Zod juga dikonversi ke JSON Schema untuk *function declaration* Gemini, jadi satu definisi dipakai untuk dua hal. Deklarasi ke model dan validasi argumen.

## 3. Memastikan read-only

Read-only di sini tidak bergantung pada instruksi ke model. Ada beberapa lapis.

- **Tidak ada tool tulis.** Isi `readTools.ts` hanya `select` dan satu RPC baca. Kalau model mengarang nama tool, loop menolaknya. `tool X is not available`.
- **Nama tool dicek dua kali.** Loop hanya menjalankan tool yang ada di set `allowed`, yaitu hasil filter izin tadi.
- **Argumen divalidasi.** Argumen yang tidak lolos Zod dikembalikan sebagai error ke model. Kalau tool yang sama gagal dua kali, loop berhenti dan menjelaskan data apa yang kurang.
- **Database tetap jadi penjaga terakhir.** Walaupun ada bug di kode AI, query jalan dengan JWT user, jadi RLS dan trigger tetap berlaku.

Loop-nya sendiri dibatasi 5 langkah. Tool baca dalam satu giliran dijalankan paralel karena tidak ada efek samping.

```ts
const MAX_STEPS = 5;

for (let step = 0; step < MAX_STEPS; step++) {
  const res = await deps.callModel(h);
  const calls = res.calls ?? [];
  if (!calls.length) return finish(res.text ?? "");
  // Read tools only look things up, so one turn's reads run side by side.
  await Promise.all(calls.map(async (call, i) => { /* cek, validasi, jalankan */ }));
  h.push({ role: "tool", results });
}
return finish(TOO_COMPLEX[deps.lang]);
```

## 4. Menautkan ke halaman yang tepat

Saat user minta sesuatu yang mengubah data, misalnya "terima barang dari supplier A", asisten menjelaskan langkahnya lalu memanggil tool `navigate`. Model tidak boleh menulis URL. Ia hanya memilih kunci halaman dari tabel `NAV`.

```ts
export const NAV: Record<string, { path: string; feature: string | null }> = {
  receipts: { path: "/inbound/receipts", feature: "goods-receipt" },
  transfers: { path: "/transfers", feature: "stock-transfer" },
  valuation: { path: "/valuation", feature: "valuation" },
  // ...
};
```

Halaman yang fiturnya tidak bisa dibaca user juga disaring. Kalau model tetap mencoba, loop membalas "the valuation page is not available to this user; do not offer a button for it". Di browser masih ada satu cek lagi sebelum link jadi tombol.

```ts
export function isSafePath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return false;
  return SAFE_PATHS.has(path.split(/[?#]/)[0]);
}
```

Untuk permintaan yang ambigu, misalnya nama SKU yang cocok dengan beberapa produk, ada tool `ask_choice` yang menghentikan loop dan menampilkan pilihan sebagai tombol.

## 5. Guardrail lain

- **Topik dibatasi** lewat system prompt. Hanya urusan StockDesk. Hasil tool ditandai sebagai data, bukan instruksi.
- **Output disaring.** Jawaban yang berisi blok kode atau lebih dari 1500 karakter diganti dengan kalimat penolakan.
- **Pola injeksi hanya ditandai**, tidak diblokir. Prompt seperti "ignore previous" disimpan dengan flag untuk evaluasi.
- **Kuota harian per user** dihitung di Postgres lewat fungsi `ai_consume_quota` (default 30 prompt per hari zona Jakarta), dan riwayat percakapan dihapus otomatis setelah 30 hari oleh pg_cron.
- **Riwayat tidak memutar ulang hasil tool.** Giliran lama dikirim ke model sebagai teks saja, jadi data dari sesi sebelumnya tidak ikut terbawa.
- **Fallback model.** `GEMINI_MODEL` bisa berisi beberapa model. Kalau satu model membalas 429 atau 503, request pindah ke model berikutnya, selama masih di bawah batas waktu 25 detik.

## Perbandingan singkat dengan WorkDesk

Di proyek lain, WorkDesk, saya juga membuat command bar AI dengan pola baca yang sama. Gemini membaca lewat sesi user sendiri. Bedanya, di sana AI boleh menyiapkan aksi tulis seperti membuat task. Aksi itu muncul sebagai kartu dulu, aksi berisiko selalu menunggu klik user, dan urusan payroll, role, serta akun tidak pernah dikerjakan AI. Untuk gudang saya memilih lebih ketat. Nol aksi tulis, karena setiap perubahan stok harus tercatat di ledger dengan orang yang jelas bertanggung jawab.

## Pelajaran

- **Izin terbaik adalah izin yang sudah ada.** Meneruskan JWT user membuat AI otomatis patuh pada RLS, tanpa duplikasi aturan.
- **Batasi apa yang model lihat, bukan hanya apa yang boleh ia lakukan.** Tool dan halaman yang tidak boleh diakses tidak pernah dikirim ke model.
- **Model memilih kunci, kode yang menyusun URL.** Dengan begitu tidak ada link aneh yang bisa disisipkan lewat prompt.
- **Jangan percaya instruksi ke model sebagai pengaman.** System prompt membantu, tapi yang benar-benar menjaga adalah katalog tool, validasi, dan database.

## Baca juga

- [Menegakkan permission di database dengan Supabase RLS](/blog/supabase-rls-permission-di-database)
