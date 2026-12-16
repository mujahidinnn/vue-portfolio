---
title: Menjalankan Latihan Kode Langsung di Browser, Tanpa Server Eksekusi
description: Cara Ruang Materi menjalankan dan memeriksa kode pelajar di iframe sandbox dan Web Worker, plus ujian akhir yang dinilai di database.
date: 2026-12-01
thumbnail: /blog/latihan-kode-di-browser-ruang-materi.webp
---

Ruang Materi adalah platform belajar ngoding berbahasa Indonesia yang saya bangun dengan Astro, React, dan Supabase. Di setiap bab ada latihan kode: pelajar menulis HTML/CSS, JavaScript, Express, Python, PHP, bahkan perintah MikroTik, lalu menekan **Periksa** dan langsung tahu kodenya lolos atau belum.

Pilihan termudahnya adalah mengirim kode ke server lalu menjalankannya di container. Tapi itu berarti biaya, antrean, dan risiko keamanan dari kode orang lain yang jalan di mesin saya. Jadi saya memilih cara lain: **semua kode dijalankan di browser pelajar sendiri**, di dalam sandbox. Yang tetap dinilai di server hanya satu hal yang memang harus jujur, yaitu ujian akhir.

## 1. Iframe sandbox tanpa same-origin

Setiap kali kode dijalankan, saya membuat dokumen HTML utuh lalu memasukkannya ke iframe lewat `srcdoc`. Iframe-nya hanya diberi `allow-scripts`, tanpa `allow-same-origin`. Akibatnya iframe punya origin `null`: script di dalamnya jalan, tapi tidak bisa membaca cookie, localStorage, atau sesi login halaman induk.

```ts
const nonce = crypto.randomUUID();
const frame = previewEl ?? document.createElement("iframe");
frame.setAttribute("sandbox", "allow-scripts");
frame.hidden = true;
document.body.appendChild(frame);

window.addEventListener("message", onMessage);
frame.srcdoc = buildSandboxDoc({ kind, files, setup, tests, nonce });
```

Komunikasi balik hanya lewat `postMessage`. Pesan diterima kalau `e.source` adalah iframe tersebut **dan** membawa `nonce` yang sama dengan run saat ini. Dengan begitu, hasil dari run lama yang telat datang tidak tertukar dengan run yang baru.

```ts
const onMessage = (e: MessageEvent) => {
  if (e.source !== frame.contentWindow) return;
  if (e.data?.nonce !== nonce) return;
  if (e.data.ready) return arm(3000);
  finish({ logs: e.data.logs ?? [], results: e.data.results ?? [], error: e.data.error });
};
```

Untuk latihan HTML/CSS, iframe ini sekaligus menjadi pratinjau yang dilihat pelajar. Untuk jenis lain, iframe-nya tersembunyi dan dibuang setelah selesai.

## 2. Worker di dalam iframe, dan dua lapis batas waktu

Musuh utama runner di browser adalah `while (true) {}`. Kalau loop seperti itu jalan di thread halaman, tab langsung beku. Karena itu latihan JavaScript dan Express dijalankan di **Web Worker** yang dibuat dari Blob di dalam iframe:

```js
const w = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: "text/javascript" })));
w.onmessage = (e) => post(e.data);
w.onerror = (e) => { e.preventDefault(); post({ logs: [], results: [], error: e.message }); };
```

Halaman induk memasang timer 3 detik. Kalau waktu habis, `srcdoc` iframe dikosongkan. Mengganti dokumen ikut mematikan worker di dalamnya, sehingga loop yang kabur benar-benar berhenti.

Masih ada kasus kode yang harus jalan di thread halaman, misalnya latihan DOM. Untuk itu ada lapis kedua: sebelum dijalankan, kode pelajar dilewatkan ke `guardLoops`, yang menyisipkan pemanggilan `__lp()` di awal setiap badan `for`, `while`, dan `do`. String, template literal, dan komentar dilewati.

```ts
const start = Date.now();
g.__lp = () => {
  if (Date.now() - start > p.limit) throw new Error("Kode berjalan terlalu lama");
};
```

Batas di dalam sandbox (2,5 detik) sengaja lebih pendek dari batas di halaman induk (3 detik), supaya loop sempat melempar error yang rapi sebelum dipotong paksa. Saya juga menandai keterbatasannya di kode: regex literal dan loop tanpa kurung kurawal belum dijaga. Kalau suatu saat dibutuhkan, baru saya pakai parser sungguhan.

## 3. Memeriksa jawaban: tes sebagai ekspresi

Setiap latihan punya daftar tes berbentuk `{ name, check }`. `check` adalah ekspresi yang harus bernilai `true` setelah kode pelajar dijalankan. Engine sandbox menjalankan setup, lalu kode pelajar, lalu setiap tes satu per satu:

```ts
const err = load(p.setup) ?? load(p.code);
if (err !== undefined) return { logs, results: [], error: msg(err) };
if (p.web) await new Promise((r) => setTimeout(r, 50)); // beri waktu render async

for (const t of p.tests) {
  const e = load(`globalThis.__check = (async () => (${t.check}))();`);
  if (e !== undefined) { results.push({ name: t.name, pass: false, error: msg(e) }); continue; }
  results.push({ name: t.name, pass: (await g.__check) === true });
}
```

`load` menjalankan kode sebagai *classic script*, bukan `eval`. Alasannya, classic script berbagi lingkup leksikal global, jadi `const total = ...` yang ditulis pelajar tetap terlihat oleh tes berikutnya. Semua `console.log` juga dialihkan ke array `logs` agar bisa ditampilkan di panel output.

Satu detail kecil yang sempat bikin bug: data yang disisipkan ke `<script>` di-escape karakter `<`-nya. Tanpa itu, kode pelajar yang mengandung `</script>` bisa menutup harness lebih awal.

## 4. Python dan PHP: tetap di browser, lewat WebAssembly

Python dijalankan dengan **Pyodide**, dan PHP dengan **php-wasm**, keduanya di worker dalam iframe yang sama. Masalahnya, mengunduh runtime bisa makan belasan detik. Kalau timer 3 detik langsung berlaku, latihan pertama selalu gagal.

Solusinya, timer awal untuk Python/PHP dibuat 60 detik. Begitu runtime siap, worker mengirim pesan `{ ready: true }`, dan halaman induk memasang ulang timer menjadi 3 detik. Jadi yang dihitung adalah waktu kode pelajar, bukan waktu unduh.

Untuk Python, iframe-nya juga dipakai ulang selama halaman terbuka agar Pyodide cukup dimuat sekali. Supaya run sebelumnya tidak mengotori run berikutnya, setiap run memakai `globals` baru dan isi `builtins` dikembalikan ke kondisi awal. Fungsi `input()` sengaja diganti dengan fungsi yang melempar pesan "input() tidak tersedia di latihan ini", karena tidak ada keyboard interaktif di sandbox.

## 5. Ujian akhir: dinilai di database, bukan di browser

Untuk latihan, saya menerima kenyataan bahwa tesnya publik. Komentar di migrasinya pun jujur: baris `code_progress` berarti "sudah dijalankan dan lolos", bukan bukti. Pelajar yang mau curang di latihan hanya merugikan dirinya sendiri.

Ujian akhir berbeda, karena hasilnya menjadi sertifikat. Di sini kunci jawaban **tidak pernah dikirim ke browser**. Semua logikanya ada di fungsi Postgres `security definer` di Supabase:

- `start_exam_attempt` mengambil soal acak dari bank soal, mengacak urutan opsi per soal, lalu menyimpan urutan itu di baris percobaan beserta tenggat waktu.
- `exam_attempt_questions` mengembalikan soal dan opsi dalam urutan yang sudah diacak, tanpa kunci.
- `submit_exam_attempt` menerima jawaban berupa **posisi opsi yang ditampilkan**, lalu memetakannya kembali ke kunci asli.

```sql
if now() > a.deadline + public.exam_grace() then
  raise exception 'Waktu ujian sudah habis' using errcode = 'P0001';
end if;

-- Jawaban adalah posisi yang ditampilkan; option_orders memetakannya ke kunci.
select count(*) filter (
  where (a.option_orders -> q.id::text ->> (p_answers ->> q.id::text)::int)::int = q.answer
), count(*) into correct, total
from public.exam_questions q where q.id = any(a.question_ids);
```

Fungsi ini juga mengunci baris percobaan dengan `for update`, menolak jawaban untuk soal yang bukan bagian dari percobaan itu, dan menolak pengumpulan ganda. Timer di browser hanya tampilan: hitung mundurnya diambil dari selisih tenggat server, jadi HP yang jamnya salah tetap mengumpulkan tepat waktu, dan yang benar-benar menentukan tetap `now()` di database.

## Hasilnya

- **Tidak ada server eksekusi kode.** Enam jenis latihan (web, JS, Express, Python, PHP, MikroTik) jalan di browser pelajar.
- Loop tak berujung tidak membekukan tab, karena ada worker, timer di halaman induk, dan loop guard.
- Kode pelajar tidak bisa menyentuh sesi login, karena iframe ber-origin `null`.
- Ujian yang menentukan sertifikat dinilai di Postgres, dengan kunci jawaban yang tidak pernah keluar ke klien.

Pelajaran terbesar buat saya adalah memisahkan apa yang perlu dipercaya dan apa yang tidak. Latihan cukup "jujur ke diri sendiri", jadi boleh sepenuhnya di klien. Ujian harus tahan dicurangi, jadi logikanya pindah ke tempat yang tidak bisa disentuh pelajar. Hasilnya bisa dicoba di [ruang-materi.my.id](https://ruang-materi.my.id).

## Baca juga

- [Aplikasi local-first tanpa backend](/blog/aplikasi-local-first-tanpa-backend-dexie)
- [Ruang Materi: dari slide jadi kursus online](/blog/ruang-materi-dari-slide-ke-kursus-online)
