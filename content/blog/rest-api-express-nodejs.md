---
title: "Membuat REST API dengan Express dan Node.js dari Nol"
description: Tutorial Express 5 langkah demi langkah, mulai dari routing, SQLite bawaan Node.js, validasi Zod, penanganan error, sampai pengujian.
date: 2026-12-16
thumbnail: /blog/rest-api-express-nodejs.webp
---

Hampir semua aplikasi frontend butuh tempat menyimpan data. Di tutorial ini kita akan membuat sendiri REST API untuk mengelola daftar tugas, mulai dari folder kosong sampai bisa diuji otomatis. Siapkan secangkir kopi, lalu mari mulai.

## Tujuan

Di akhir tutorial kamu punya API dengan endpoint berikut:

| Method | Path | Fungsi |
| --- | --- | --- |
| GET | `/tasks` | Daftar tugas, bisa difilter `?done=true` |
| GET | `/tasks/:id` | Detail satu tugas |
| POST | `/tasks` | Tambah tugas |
| PATCH | `/tasks/:id` | Ubah judul atau status |
| DELETE | `/tasks/:id` | Hapus tugas |

Datanya disimpan di SQLite, input divalidasi, dan semua error dibalas dalam bentuk JSON yang konsisten.

## Prasyarat

- Node.js 24 atau lebih baru (cek dengan `node -v`)
- Dasar JavaScript, terutama `async` dan `await`
- Terminal dan editor kode

Kita memakai `node:sqlite`, modul SQLite bawaan Node.js, jadi tidak perlu memasang server database apa pun.

## Langkah 1: Siapkan proyek

```bash
mkdir api-tugas
cd api-tugas
npm init -y
npm pkg set type=module
npm pkg set scripts.dev="node --watch server.js"
npm pkg set scripts.start="node server.js"
npm pkg set scripts.test="node --test"
npm install express zod helmet cors
```

`type=module` membuat kita bisa memakai `import`. Opsi `--watch` menyalakan ulang server setiap kali file disimpan, sehingga kamu tidak perlu nodemon.

Fungsi tiap paket:

- `express` untuk routing dan middleware
- `zod` untuk memvalidasi input
- `helmet` untuk memasang header keamanan
- `cors` agar API bisa dipanggil dari frontend di origin lain

Struktur akhirnya seperti ini:

```text
api-tugas/
|_ app.js
|_ db.js
|_ server.js
|_ app.test.js
|_ package.json
```

## Langkah 2: Server pertama

Buat `app.js`:

```js
import express from "express";

export const app = express();

app.get("/", (req, res) => {
  res.json({ message: "API tugas jalan" });
});
```

Lalu `server.js`:

```js
import { app } from "./app.js";

const port = process.env.PORT ?? 3000;

app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Server jalan di http://localhost:${port}`);
});
```

Aplikasi sengaja dipisah dari `listen`. Nanti saat pengujian, kita bisa mengimpor `app` dan menjalankannya di port acak tanpa bentrok dengan server yang sedang jalan. Sejak Express 5, error saat `listen` (misalnya port terpakai) dikirim ke callback, jadi jangan lupa memeriksanya.

Jalankan `npm run dev`, lalu buka `http://localhost:3000`.

## Langkah 3: Siapkan database

Buat `db.js`:

```js
import { DatabaseSync } from "node:sqlite";

export const db = new DatabaseSync(process.env.DB_FILE ?? "tasks.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0
  )
`);
```

`CREATE TABLE IF NOT EXISTS` aman dijalankan berulang kali. SQLite tidak punya tipe boolean, jadi kolom `done` berisi `0` atau `1`. Lokasi file database bisa diganti lewat `DB_FILE`, berguna untuk pengujian dengan database di memori.

## Langkah 4: Baca data

Tambahkan di `app.js`:

```js
import { db } from "./db.js";

const toTask = (row) => ({ ...row, done: Boolean(row.done) });

app.get("/tasks", (req, res) => {
  const { done } = req.query;
  const rows =
    done === undefined
      ? db.prepare("SELECT * FROM tasks ORDER BY id").all()
      : db
          .prepare("SELECT * FROM tasks WHERE done = ? ORDER BY id")
          .all(done === "true" ? 1 : 0);
  res.json(rows.map(toTask));
});

const findTask = (id) => db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);

app.get("/tasks/:id", (req, res) => {
  const row = findTask(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Tugas tidak ditemukan" });
  res.json(toTask(row));
});
```

Perhatikan tanda `?` pada query. Itu prepared statement: nilai dari pengguna dikirim terpisah dari perintah SQL, sehingga aman dari SQL injection. Jangan pernah menyusun query dengan menempelkan input pengguna ke dalam string.

`req.params.id` selalu string, makanya diubah dengan `Number`. Kalau isinya bukan angka, hasilnya `NaN`, baris tidak ditemukan, dan pengguna mendapat 404.

## Langkah 5: Validasi dan tambah data

Jangan percaya input dari luar. Kita buat skema dengan Zod:

```js
import { z } from "zod";

const taskSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  done: z.boolean().optional(),
});

app.use(express.json());

app.post("/tasks", (req, res) => {
  const { title, done = false } = taskSchema.parse(req.body);
  const result = db
    .prepare("INSERT INTO tasks (title, done) VALUES (?, ?)")
    .run(title, done ? 1 : 0);
  res.status(201).json(toTask(findTask(result.lastInsertRowid)));
});
```

`express.json()` membaca body JSON dan mengisinya ke `req.body`. Middleware ini harus dipasang sebelum route yang membutuhkannya. `strictObject` menolak properti yang tidak dikenal, jadi salah ketik seperti `titel` langsung ketahuan. `parse` melempar error kalau data tidak sesuai, dan error itu akan kita tangkap di Langkah 7.

Status `201` artinya data baru berhasil dibuat.

## Langkah 6: Ubah dan hapus

```js
app.patch("/tasks/:id", (req, res) => {
  const row = findTask(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Tugas tidak ditemukan" });

  const changes = taskSchema.partial().parse(req.body);
  const next = { ...toTask(row), ...changes };

  db.prepare("UPDATE tasks SET title = ?, done = ? WHERE id = ?").run(
    next.title,
    next.done ? 1 : 0,
    row.id,
  );
  res.json(next);
});

app.delete("/tasks/:id", (req, res) => {
  const result = db
    .prepare("DELETE FROM tasks WHERE id = ?")
    .run(Number(req.params.id));
  if (result.changes === 0) {
    return res.status(404).json({ error: "Tugas tidak ditemukan" });
  }
  res.status(204).end();
});
```

`partial()` membuat semua field opsional, cocok untuk PATCH yang hanya mengirim bagian yang berubah. Status `204` berarti berhasil tanpa isi balasan.

## Langkah 7: Penanganan error

Di Express 5, error yang dilempar dari handler, termasuk dari handler `async`, otomatis diteruskan ke middleware error. Jadi kamu tidak perlu membungkus setiap route dengan `try` dan `catch`.

Letakkan ini setelah semua route:

```js
app.use((req, res) => {
  res.status(404).json({ error: "Endpoint tidak ditemukan" });
});

app.use((err, req, res, next) => {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ error: z.prettifyError(err) });
  }
  const status = err.status ?? 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? "Terjadi kesalahan di server" : err.message,
  });
});
```

Middleware error dikenali dari jumlah parameternya, yaitu empat. Walaupun `next` tidak dipakai, jangan dihapus. Detail error 500 cukup dicatat di server, jangan dikirim ke pengguna karena bisa membocorkan isi sistem. JSON yang rusak sudah membawa `status` 400 dari Express, sehingga ikut tertangani.

Terakhir, pasang `helmet()` dan `cors()` di bagian paling atas. Saat produksi, batasi `cors` ke domain frontend kamu lewat variabel `CORS_ORIGIN`.

## Langkah 8: Uji API

Coba dulu secara manual:

```bash
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Belajar Express"}'

curl http://localhost:3000/tasks

curl -X PATCH http://localhost:3000/tasks/1 \
  -H "Content-Type: application/json" \
  -d '{"done":true}'
```

Setelah itu buat pengujian otomatis di `app.test.js` (isinya ada di kode lengkap) memakai `node:test` dan `fetch` bawaan Node.js. Menjalankan server di port `0` membuat sistem memilih port kosong. Jalankan dengan `npm test`.

## Kode lengkap

`db.js`

```js
import { DatabaseSync } from "node:sqlite";

export const db = new DatabaseSync(process.env.DB_FILE ?? "tasks.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0
  )
`);
```

`app.js`

```js
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { z } from "zod";
import { db } from "./db.js";

export const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ?? "*" }));
app.use(express.json());

const taskSchema = z.strictObject({
  title: z.string().trim().min(1).max(200),
  done: z.boolean().optional(),
});

const toTask = (row) => ({ ...row, done: Boolean(row.done) });
const findTask = (id) => db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
const notFound = (res) =>
  res.status(404).json({ error: "Tugas tidak ditemukan" });

app.get("/", (req, res) => {
  res.json({ message: "API tugas jalan" });
});

app.get("/tasks", (req, res) => {
  const { done } = req.query;
  const rows =
    done === undefined
      ? db.prepare("SELECT * FROM tasks ORDER BY id").all()
      : db
          .prepare("SELECT * FROM tasks WHERE done = ? ORDER BY id")
          .all(done === "true" ? 1 : 0);
  res.json(rows.map(toTask));
});

app.get("/tasks/:id", (req, res) => {
  const row = findTask(Number(req.params.id));
  if (!row) return notFound(res);
  res.json(toTask(row));
});

app.post("/tasks", (req, res) => {
  const { title, done = false } = taskSchema.parse(req.body);
  const result = db
    .prepare("INSERT INTO tasks (title, done) VALUES (?, ?)")
    .run(title, done ? 1 : 0);
  res.status(201).json(toTask(findTask(result.lastInsertRowid)));
});

app.patch("/tasks/:id", (req, res) => {
  const row = findTask(Number(req.params.id));
  if (!row) return notFound(res);

  const changes = taskSchema.partial().parse(req.body);
  const next = { ...toTask(row), ...changes };

  db.prepare("UPDATE tasks SET title = ?, done = ? WHERE id = ?").run(
    next.title,
    next.done ? 1 : 0,
    row.id,
  );
  res.json(next);
});

app.delete("/tasks/:id", (req, res) => {
  const result = db
    .prepare("DELETE FROM tasks WHERE id = ?")
    .run(Number(req.params.id));
  if (result.changes === 0) return notFound(res);
  res.status(204).end();
});

app.use((req, res) => {
  res.status(404).json({ error: "Endpoint tidak ditemukan" });
});

app.use((err, req, res, next) => {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ error: z.prettifyError(err) });
  }
  const status = err.status ?? 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? "Terjadi kesalahan di server" : err.message,
  });
});
```

`server.js`

```js
import { app } from "./app.js";

const port = process.env.PORT ?? 3000;

app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Server jalan di http://localhost:${port}`);
});
```

`app.test.js`

```js
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.DB_FILE = ":memory:";
const { app } = await import("./app.js");

let server;
let base;

before(() => {
  return new Promise((resolve) => {
    server = app.listen(0, () => {
      base = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
});

after(() => server.close());

const send = (method, path, body) =>
  fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });

test("alur tambah, ubah, hapus", async () => {
  const created = await send("POST", "/tasks", { title: "Belajar" });
  assert.equal(created.status, 201);
  const { id } = await created.json();

  const updated = await send("PATCH", `/tasks/${id}`, { done: true });
  assert.equal((await updated.json()).done, true);

  assert.equal((await send("DELETE", `/tasks/${id}`)).status, 204);
  assert.equal((await send("GET", `/tasks/${id}`)).status, 404);
});

test("judul kosong ditolak", async () => {
  const res = await send("POST", "/tasks", { title: "  " });
  assert.equal(res.status, 400);
});
```

Variabel `DB_FILE` diisi sebelum `app.js` diimpor, makanya dipakai `await import`. Import statis selalu dijalankan lebih dulu daripada baris kode lain.

## Error yang sering muncul

**`Cannot use import statement outside a module`**. Kamu belum menambahkan `"type": "module"` di `package.json`.

**`EADDRINUSE: address already in use :::3000`**. Port masih dipakai proses lain. Matikan server lama, atau jalankan `PORT=4000 npm run dev`.

**Body selalu `undefined` dan balasannya 400**. Header `Content-Type: application/json` belum dikirim, atau `express.json()` dipasang setelah route. Di Express 5, `req.body` bernilai `undefined` kalau tidak ada yang mengisinya.

**`Missing parameter name` saat memakai `app.get("*")`**. Express 5 mewajibkan wildcard diberi nama, misalnya `"/*splat"`. Untuk 404, cukup pakai `app.use` seperti di atas.

**`No such built-in module: node:sqlite`**. Versi Node.js kamu terlalu lama. Perbarui ke versi 24.

## Ringkasan

Kita sudah membuat REST API dengan Express 5, menyimpan data di SQLite, memvalidasi input dengan Zod, menyeragamkan balasan error, dan mengujinya otomatis. Langkah berikutnya, kamu bisa menambahkan pagination, autentikasi, atau memindahkan database ke PostgreSQL saat aplikasinya mulai dipakai banyak orang.

Terima kasih sudah mampir, semoga bermanfaat.

## Referensi

- [Dokumentasi Express](https://expressjs.com/)
- [Migrasi ke Express 5](https://expressjs.com/en/guide/migrating-5.html)
- [Penanganan error di Express](https://expressjs.com/en/guide/error-handling.html)
- [node:sqlite](https://nodejs.org/api/sqlite.html)
- [Test runner Node.js](https://nodejs.org/api/test.html)
- [Dokumentasi Zod](https://zod.dev/)
