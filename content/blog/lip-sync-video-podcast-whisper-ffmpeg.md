---
title: "Lip-Sync Otomatis untuk Video Podcast Animasi, Whisper + ffmpeg"
description: Cara saya membuat mulut karakter animasi bergerak mengikuti kata, memakai timestamp per kata dari Whisper lalu dirender ffmpeg ke video 9:16.
date: 2026-12-01
thumbnail: /blog/lip-sync-video-podcast-whisper-ffmpeg.webp
---

Pipeline podcast otomatis saya menghasilkan audio dari TTS multi-speaker. Audio saja kurang menarik untuk video pendek, jadi saya butuh visual. Dua atau tiga karakter duduk di studio, dan mulutnya bergerak saat mereka bicara. Masalahnya, semua harus otomatis. Tidak ada animator, tidak ada After Effects, dan render harus muat di runner CI dengan 2 core.

Hasil akhirnya, yaitu satu script Node yang mengambil audio, mencari waktu setiap kata, memetakan huruf ke bentuk mulut, lalu menyuruh ffmpeg menyusun semuanya jadi video 1080x1920.

## Alurnya

```
Naskah (per baris: speaker, teks, emosi)
   │
   ▼
TTS multi-speaker ──► a.wav
   │
   ▼
Whisper (timestamp per kata) ──► dicocokkan ke kata naskah
   │
   ▼
Sisipkan jeda antar giliran + tempo sedikit lebih lambat
   │
   ▼
Volume per 1/15 detik + huruf aktif ──► viseme (X/A/I/O/U/mid)
   │
   ▼
ffmpeg: sprite karakter + crop via sendcmd + subtitle ──► MP4 9:16
```

## 1. Timestamp per kata dari Whisper

Saya transkrip ulang audio hasil TTS memakai `whisper-large-v3` (lewat API Groq) dengan `timestamp_granularities[]=word`. Ada satu masalah, yaitu di file panjang, timestamp kata bisa meleset sampai sekitar 0,7 detik. Di potongan pendek hasilnya jauh lebih akurat. Karena itu audio saya potong kira-kira tiap 15 detik, **tepat di tengah bagian hening** supaya tidak ada kata yang terpotong.

```js
const sl = spawnSync("ffmpeg",
  ["-i", file, "-af", "silencedetect=noise=-35dB:d=0.15", "-f", "null", "-"],
  { encoding: "utf8" }).stderr;

const cuts = [0];
ss.forEach((a, i) => {
  const m = (a + (se[i] ?? total)) / 2;           // titik tengah hening
  if (m - cuts.at(-1) >= 15 && total - m > 3) cuts.push(m);
});
```

Setiap potongan dikirim terpisah, lalu waktunya digeser kembali dengan offset potongan.

Kata dari Whisper tidak selalu sama dengan naskah, apalagi untuk bahasa gaul. Jadi saya cocokkan dua urutan kata itu dengan **LCS** (dynamic programming). Dua kata dianggap sama kalau identik, salah satunya prefiks yang lain, atau jarak Levenshtein-nya kecil.

```js
const same = (a, b) =>
  a === b ||
  (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) ||
  (a.length >= 4 && b.length >= 4 &&
    lev(a, b) <= Math.floor(Math.max(a.length, b.length) / 4));
```

Kata naskah yang tidak ketemu pasangannya diberi waktu hasil interpolasi, dibagi proporsional menurut jumlah huruf di antara dua kata yang cocok. Kalau yang cocok kurang dari 50%, hasil Whisper dibuang dan saya kembali ke estimasi dari jeda hening.

## 2. Jeda antar giliran bicara

Audio TTS multi-speaker cenderung "nyamber". Orang kedua langsung bicara begitu orang pertama selesai. Jadi di setiap pergantian baris saya sisipkan atau pangkas hening. Panjang jedanya bisa diatur dari naskah, dan kalau tidak diisi, ditebak dari emosi dan tanda baca.

```js
const gapOf = (a, b) => {
  const g = raw(a, b);
  const sesudahPanjang = a.speaker !== b.speaker && a.text.split(/\s+/).length >= 14;
  return Math.min(0.9, Math.max(sesudahPanjang ? 0.45 : 0.3, g));
};
```

Titik potongnya hanya diambil dari hening (hasil `silencedetect`) yang menempel di batas klip asli, bukan dari perkiraan Whisper, supaya awal kata tidak ikut terpotong. Audio lalu disusun ulang dengan `atrim` + `apad` + `concat`, ditambah `atempo=0.93` agar temponya lebih santai tanpa mengubah nada. Semua timestamp kata ikut dipetakan ulang dengan fungsi yang sama, jadi mulut dan subtitle tetap sinkron.

## 3. Dari kata ke bentuk mulut

Saya pakai enam *viseme*. `X` (mingkem), `A`, `I` (E ikut ke sini), `O`, `U`, dan `mid` (setengah buka). Video berjalan per jendela 1/15 detik. Untuk setiap jendela, script menghitung dua hal.

1. **Volume (RMS)** dari PCM mentah. Di bawah persentil 15 dianggap hening dan mulut tertutup. Di atas persentil 40 dianggap keras, jadi mulut boleh terbuka lebar.
2. **Huruf yang sedang diucapkan**, yaitu posisi waktu di dalam kata aktif (dari Whisper) dikali panjang kata.

```js
const VOWEL = { a: 1, i: 2, e: 2, o: 3, u: 4 };
function viseme(letters, p, loud) {
  if ("mbp".includes(letters[p])) return 0;   // bibir rapat
  for (const d of [0, 1, -1, 2, -2]) {          // cari vokal terdekat
    const v = VOWEL[letters[p + d]];
    if (v) return loud || v !== 1 ? v : 5;      // A yang pelan → setengah buka
  }
  return 5;
}
```

Konsonan m/b/p memaksa bibir rapat. Selain itu, mulut mengikuti vokal terdekat. Ada satu kasus khusus. Timestamp kata pertama Whisper kadang telat lebih dari 2 detik. Jadi awal baris saya mundurkan ke suara pertama yang terdeteksi setelah baris sebelumnya selesai, maksimal 3 detik ke belakang.

## 4. Karakter Open Peeps dan sprite

Karakternya memakai Open Peeps (CC0), dengan konfigurasi tampilan ala opsi `open-peeps` DiceBear. Rendernya dilakukan lokal dari paket komponen React lewat `renderToStaticMarkup`, jadi tidak butuh internet. Mulut aslinya saya sembunyikan dengan `clipPath` yang melubangi area mulut, lalu bentuk viseme saya gambar sendiri sebagai SVG di koordinat yang sama.

```js
const wrap = (fc) =>
  `<defs><clipPath id="nm"><path clip-rule="evenodd"
     d="M-400 -400H800V800H-400Z M40 196H244V280H40Z"/></clipPath></defs>
   <g clip-path="url(#nm)">${fc}</g>${MOUTH[state]}`;
```

Setiap kombinasi (karakter × emosi × viseme) dirender ke PNG lewat resvg dan di-cache berdasarkan hash. Emosi hanya mengubah mata dan alis secara halus, sedangkan mulut tetap dikendalikan viseme.

Bagian yang paling menentukan performa. Semua PNG itu **digabung jadi satu sprite sheet per karakter** dengan `hstack`/`vstack`. Kolomnya berisi 6 viseme, lalu satu kolom diam dan satu kolom kedip. Barisnya adalah emosi. Karakter yang sedang tidak bicara digelapkan sedikit dengan `colorchannelmixer`.

## 5. Menyusun video dengan ffmpeg

Alih-alih membuat ribuan frame, setiap karakter cukup jadi **satu input gambar** yang di-*loop*, lalu di-`crop` ke sel sprite yang tepat. Posisi crop diubah per waktu memakai `sendcmd` (angka di bawah hanya contoh).

```
0.067 crop@c0 x 400, crop@c0 y 0;
0.133 crop@c0 x 800, crop@c0 y 0, crop@c1 x 2400, crop@c1 y 0;
```

Baris perintah hanya ditulis saat sel berubah, jadi file perintahnya tetap kecil. Gerakan lain cukup berupa ekspresi di `overlay`. Badan yang bicara memantul kecil, sedangkan yang diam bernapas pelan.

```js
const y = `if(${S},${L.y}-abs(7*sin(t*8)),${L.y}+4*sin(t*1.7+${phase}))`;
`[${base}][c${ci}]overlay=x=${L.seats[w].x}:y='${y}':eval=frame[c${ci}out]`
```

Urutan lapisannya, yaitu latar studio (SVG → PNG), karakter, potongan meja + mic di depan karakter, lalu subtitle ASS dengan `PlayResX: 1080` / `PlayResY: 1920`. Untuk momen tertentu, misalnya ajakan komen atau baris beremosi kuat, ada cut ke close-up, yaitu frame di-`crop` ke area wajah, di-`scale` ke 1080x1920, lalu di-overlay dengan `enable='between(t,...)'`. Render dijalankan dengan `nice -n 15` dan `-threads 2` di 30 fps.

## Hasil dan pelajaran

- **Whisper di potongan pendek jauh lebih presisi.** Memotong di tengah hening adalah perubahan kecil dengan dampak terbesar pada sinkronisasi.
- **Volume dan huruf saling melengkapi.** Volume menentukan kapan mulut terbuka, huruf menentukan bentuknya. Kalau hanya memakai salah satunya, hasilnya terlihat seperti boneka.
- **Sprite + `sendcmd` jauh lebih hemat** daripada membuat gambar per frame. Setiap gambar cukup di-decode sekali, jadi render tetap ringan di runner GitHub Actions.
- **Selalu sediakan fallback.** Tanpa Whisper, timing kata diestimasi dari proporsi huruf. Hasilnya kurang presisi, tapi video tetap jadi.

Tidak ada model lip-sync berbasis AI di sini, hanya timestamp kata, sedikit fonetik bahasa Indonesia, dan filter graph ffmpeg. Untuk karakter kartun 2D, ternyata itu sudah cukup.

## Baca juga

- [Mengendalikan GitHub Actions dari Discord](/blog/discord-slash-command-github-actions)
- [workers.dev diblokir dan Node.js gagal fetch](/blog/workers-dev-diblokir-ipv6-node)
