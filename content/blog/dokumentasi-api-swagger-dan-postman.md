---
title: "Dokumentasi API dengan Swagger dan Postman"
description: Membuat REST API kecil dengan Express, mendokumentasikannya dengan OpenAPI dan Swagger UI, lalu mengujinya di Postman dan Newman
date: 2026-12-16
thumbnail: /blog/dokumentasi-api-swagger-dan-postman.webp
---

Pernah jadi frontend yang harus menebak bentuk response API? Atau jadi backend yang ditanya hal yang sama berkali-kali, "field ini wajib tidak?" Semua itu biasanya karena dokumentasinya tidak ada, atau ada tetapi sudah tidak sesuai dengan kodenya.

Di tutorial ini kita akan membuat API catatan sederhana dengan Express, menulis dokumentasinya tepat di samping kode, menampilkannya dengan Swagger UI, lalu mengujinya dengan Postman.

## Tujuan

Di akhir tutorial kamu punya:

- REST API dengan endpoint daftar, detail, tambah, dan hapus
- halaman dokumentasi interaktif di `/docs`
- file OpenAPI yang bisa diimpor ke Postman
- collection Postman berisi test yang bisa dijalankan dari terminal

Sedikit istilah dulu. **OpenAPI** adalah format standar untuk menjelaskan API. **Swagger UI** adalah alat yang menampilkan penjelasan itu sebagai halaman web. **Postman** adalah aplikasi untuk mengirim request dan mengotomasi pengujiannya.

## Persiapan

- Node.js 22 atau lebih baru
- Postman, unduh dari situs resminya
- pemahaman dasar JavaScript dan HTTP

## Step 1: Siapkan proyek

```bash
mkdir api-catatan
cd api-catatan
npm init -y
npm pkg set type=module scripts.start="node --watch server.js"
npm install express swagger-ui-express swagger-jsdoc
```

`type=module` membuat kita bisa memakai `import`. Opsi `--watch` adalah fitur bawaan Node yang menjalankan ulang server setiap file berubah, jadi tidak perlu nodemon.

## Step 2: Buat server dan endpoint

Kita pisahkan menjadi tiga file: `app.js` untuk endpoint, `docs.js` untuk konfigurasi dokumentasi, dan `server.js` untuk menyalakan server.

Inti `app.js` seperti ini:

```js
export const app = express();
app.use(express.json());

let catatan = [{ id: 1, judul: 'Belajar OpenAPI', isi: 'Mulai dari satu endpoint' }];
let idBerikutnya = 2;

app.get('/catatan', (req, res) => res.json(catatan));
```

Data disimpan di memori supaya kita fokus ke dokumentasi. Artinya data kembali ke awal setiap server dijalankan ulang.

Endpoint yang mengubah data dilindungi dengan API key sederhana:

```js
const API_KEY = process.env.API_KEY ?? 'rahasia-lokal';

function wajibApiKey(req, res, next) {
  if (req.get('x-api-key') !== API_KEY) {
    return res.status(401).json({ pesan: 'API key tidak valid' });
  }
  next();
}
```

Nilai `rahasia-lokal` hanya untuk belajar. Di server sungguhan, wajibkan `API_KEY` dari environment variable dan jangan beri nilai default.

Perhatikan status code yang dipakai: 201 saat data dibuat, 204 saat dihapus tanpa isi response, 400 untuk input salah, 401 untuk kunci salah, dan 404 kalau data tidak ada. Dokumentasi yang baik menyebutkan semua kemungkinan ini.

## Step 3: Definisikan informasi umum dan schema

Buat `docs.js`. Bagian `components.schemas` berisi bentuk data yang dipakai berulang:

```js
CatatanBaru: {
  type: 'object',
  required: ['judul', 'isi'],
  properties: {
    judul: { type: 'string', example: 'Rapat tim' },
    isi: { type: 'string', example: 'Bahas rilis minggu depan' },
  },
},
```

Schema `Catatan` adalah `CatatanBaru` ditambah `id`, memakai `allOf`. Dengan begitu kamu tidak menulis field yang sama dua kali. Nilai `example` akan muncul otomatis di Swagger UI, jadi isilah dengan contoh yang masuk akal.

Di `securitySchemes` kita daftarkan bahwa API key dikirim lewat header `x-api-key`. Properti `apis: ['./app.js']` memberi tahu swagger-jsdoc file mana yang harus dibaca komentarnya.

## Step 4: Dokumentasikan tiap endpoint

Tulis komentar `@openapi` tepat di atas route. Isinya YAML:

```js
/**
 * @openapi
 * /catatan/{id}:
 *   get:
 *     summary: Ambil satu catatan
 *     tags: [Catatan]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Catatan ditemukan
 *       404:
 *         description: Catatan tidak ditemukan
 */
```

Ada dua hal yang sering keliru. Pertama, path parameter di OpenAPI ditulis `{id}`, walaupun di Express ditulis `:id`. Kedua, YAML sangat peka terhadap indentasi, gunakan spasi dan konsisten dua spasi.

Untuk endpoint yang butuh API key, tambahkan:

```yaml
security:
  - ApiKey: []
```

Karena komentarnya berada di dekat kode, saat kamu mengubah endpoint, kamu akan langsung melihat dokumentasi yang harus ikut diubah.

## Step 5: Tampilkan Swagger UI

```js
app.use('/docs', swaggerUi.serve, swaggerUi.setup(spesifikasi));
app.get('/openapi.json', (req, res) => res.json(spesifikasi));
```

Baris pertama membuat halaman interaktif, baris kedua menyediakan spesifikasi mentah untuk alat lain.

Jalankan `npm start`, lalu buka `http://localhost:3000/docs`. Klik tombol **Authorize**, isi `rahasia-lokal`, kemudian pilih `POST /catatan`, klik **Try it out** dan **Execute**. Kamu akan melihat request, perintah curl yang setara, dan response aslinya.

## Step 6: Impor ke Postman

Di Postman, klik **Import**, tempel `http://localhost:3000/openapi.json`, lalu pilih untuk membuat collection. Semua endpoint langsung tersedia tanpa diketik satu per satu.

Kemudian buat **Environment** bernama `lokal` dengan dua variabel:

- `baseUrl` berisi `http://localhost:3000`
- `apiKey` berisi `rahasia-lokal`

Pilih environment tersebut di pojok kanan atas. Di request, tulis URL sebagai `{{baseUrl}}/catatan`, dan isi header `x-api-key` dengan `{{apiKey}}`. Kalau nanti pindah ke server staging, kamu cukup ganti environment.

## Step 7: Tulis test di Postman

Buat collection baru bernama `Uji Catatan`, lalu dua request. Request pertama `POST {{baseUrl}}/catatan` dengan header API key, lalu pilih **Body**, **raw**, **JSON**, dan isi:

```json
{ "judul": "Rapat tim", "isi": "Bahas rilis" }
```

Buka tab **Scripts**, bagian **Post-response**, lalu isi:

```js
pm.test('Status 201', () => {
  pm.response.to.have.status(201);
});

const body = pm.response.json();

pm.test('Ada id', () => {
  pm.expect(body.id).to.be.a('number');
});

pm.environment.set('catatanId', body.id);
```

Baris terakhir menyimpan `id` hasil pembuatan ke environment. Request kedua, `GET {{baseUrl}}/catatan/{{catatanId}}`, bisa memakainya:

```js
pm.test('Status 200', () => pm.response.to.have.status(200));

pm.test('Id sama', () => {
  pm.expect(pm.response.json().id).to.eql(Number(pm.environment.get('catatanId')));
});
```

Klik **Run** pada collection untuk menjalankan keduanya berurutan.

## Step 8: Jalankan dari terminal dengan Newman

Ekspor collection (format v2.1) dan environment, simpan sebagai `uji.postman_collection.json` dan `lokal.postman_environment.json`. Saat server masih menyala, jalankan di terminal lain:

```bash
npx newman run uji.postman_collection.json -e lokal.postman_environment.json
```

Newman keluar dengan status gagal kalau ada test yang tidak lolos, jadi perintah ini bisa langsung dipasang di CI. Sebelum meng-commit file environment, pastikan tidak ada API key asli di dalamnya.

## Kode Lengkap

`app.js`

```js
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { spesifikasi } from './docs.js';

export const app = express();
app.use(express.json());

app.use('/docs', swaggerUi.serve, swaggerUi.setup(spesifikasi));
app.get('/openapi.json', (req, res) => res.json(spesifikasi));

let catatan = [{ id: 1, judul: 'Belajar OpenAPI', isi: 'Mulai dari satu endpoint' }];
let idBerikutnya = 2;

const API_KEY = process.env.API_KEY ?? 'rahasia-lokal';

function wajibApiKey(req, res, next) {
  if (req.get('x-api-key') !== API_KEY) {
    return res.status(401).json({ pesan: 'API key tidak valid' });
  }
  next();
}

/**
 * @openapi
 * /catatan:
 *   get:
 *     summary: Ambil semua catatan
 *     tags: [Catatan]
 *     responses:
 *       200:
 *         description: Daftar catatan
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Catatan'
 */
app.get('/catatan', (req, res) => res.json(catatan));

/**
 * @openapi
 * /catatan/{id}:
 *   get:
 *     summary: Ambil satu catatan
 *     tags: [Catatan]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Catatan ditemukan
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Catatan'
 *       404:
 *         description: Catatan tidak ditemukan
 */
app.get('/catatan/:id', (req, res) => {
  const item = catatan.find((c) => c.id === Number(req.params.id));
  if (!item) return res.status(404).json({ pesan: 'Catatan tidak ditemukan' });
  res.json(item);
});

/**
 * @openapi
 * /catatan:
 *   post:
 *     summary: Buat catatan baru
 *     tags: [Catatan]
 *     security:
 *       - ApiKey: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CatatanBaru'
 *     responses:
 *       201:
 *         description: Catatan dibuat
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Catatan'
 *       400:
 *         description: Data tidak lengkap
 *       401:
 *         description: API key tidak valid
 */
app.post('/catatan', wajibApiKey, (req, res) => {
  const { judul, isi } = req.body ?? {};
  if (typeof judul !== 'string' || !judul.trim() || typeof isi !== 'string') {
    return res.status(400).json({ pesan: 'judul dan isi wajib diisi' });
  }
  const baru = { id: idBerikutnya++, judul: judul.trim(), isi };
  catatan.push(baru);
  res.status(201).json(baru);
});

/**
 * @openapi
 * /catatan/{id}:
 *   delete:
 *     summary: Hapus catatan
 *     tags: [Catatan]
 *     security:
 *       - ApiKey: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: Terhapus
 *       401:
 *         description: API key tidak valid
 *       404:
 *         description: Catatan tidak ditemukan
 */
app.delete('/catatan/:id', wajibApiKey, (req, res) => {
  const sebelum = catatan.length;
  catatan = catatan.filter((c) => c.id !== Number(req.params.id));
  if (catatan.length === sebelum) {
    return res.status(404).json({ pesan: 'Catatan tidak ditemukan' });
  }
  res.status(204).end();
});
```

`docs.js`

```js
import swaggerJsdoc from 'swagger-jsdoc';

export const spesifikasi = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: { title: 'API Catatan', version: '1.0.0', description: 'API sederhana untuk catatan' },
    servers: [{ url: 'http://localhost:3000' }],
    components: {
      securitySchemes: {
        ApiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
      },
      schemas: {
        CatatanBaru: {
          type: 'object',
          required: ['judul', 'isi'],
          properties: {
            judul: { type: 'string', example: 'Rapat tim' },
            isi: { type: 'string', example: 'Bahas rilis minggu depan' },
          },
        },
        Catatan: {
          allOf: [
            { type: 'object', required: ['id'], properties: { id: { type: 'integer', example: 1 } } },
            { $ref: '#/components/schemas/CatatanBaru' },
          ],
        },
      },
    },
  },
  apis: ['./app.js'],
});
```

`server.js`

```js
import { app } from './app.js';

app.listen(3000, () => {
  console.log('API jalan di http://localhost:3000, dokumentasi di /docs');
});
```

## Error yang Sering Muncul

**Swagger UI tampil tetapi "No operations defined in spec!"**
Path di `apis` salah, atau komentar tidak diawali `/**` dan `@openapi`. Path tersebut relatif terhadap folder tempat perintah dijalankan.

**`YAMLSemanticError` atau endpoint tidak muncul**
Indentasi YAML berantakan. Periksa komentar endpoint tersebut, jangan campur tab dan spasi.

**`req.body` bernilai `undefined`**
`express.json()` belum dipasang, atau request tidak mengirim header `Content-Type: application/json`.

**Selalu mendapat 401**
Header `x-api-key` belum dikirim, atau environment di Postman belum dipilih.

**`{{baseUrl}}` tidak terganti**
Environment belum aktif, atau nama variabelnya salah ketik.

**`EADDRINUSE`**
Port 3000 sedang dipakai proses lain. Hentikan proses itu atau ganti port di `server.js`, lalu sesuaikan juga `servers` di `docs.js`.

## Rangkuman

Kamu sudah punya satu sumber dokumentasi yang hidup bersama kode, bisa dicoba langsung di browser, bisa diimpor ke Postman, dan diuji otomatis lewat Newman. Biasakan mengubah komentar OpenAPI di commit yang sama dengan perubahan endpoint, supaya tim selalu bisa percaya pada dokumentasinya.

Selamat mencoba, semoga bermanfaat.

## Referensi

- [OpenAPI Specification](https://swagger.io/specification/)
- [Swagger UI](https://swagger.io/tools/swagger-ui/)
- [swagger-jsdoc](https://github.com/Surnet/swagger-jsdoc)
- [Express](https://expressjs.com/)
- [Postman Learning Center](https://learning.postman.com/docs/introduction/overview/)
- [Newman](https://github.com/postmanlabs/newman)
