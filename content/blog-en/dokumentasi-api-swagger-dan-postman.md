---
title: "API Documentation with Swagger and Postman"
description: Build a small REST API with Express, document it with OpenAPI and Swagger UI, then test it in Postman and Newman
date: 2026-12-16
thumbnail: /blog/dokumentasi-api-swagger-dan-postman.webp
---

Ever been the frontend developer who has to guess the shape of an API response? Or the backend developer who keeps getting asked the same thing over and over, "is this field required or not?" It usually happens because the documentation doesn't exist, or it exists but no longer matches the code.

In this tutorial we will build a simple notes API with Express, write its documentation right next to the code, show it with Swagger UI, and then test it with Postman.

## Goal

By the end of the tutorial you will have the following.

- a REST API with list, detail, create, and delete endpoints
- an interactive documentation page at `/docs`
- an OpenAPI file you can import into Postman
- a Postman collection with tests you can run from the terminal

A few terms first. **OpenAPI** is the standard format for describing an API. **Swagger UI** is a tool that shows that description as a web page. **Postman** is an app for sending requests and automating their testing.

## Prerequisites

- Node.js 22 or newer
- Postman, downloaded from its official site
- basic knowledge of JavaScript and HTTP

## 1. Set up the project

```bash
mkdir api-catatan
cd api-catatan
npm init -y
npm pkg set type=module scripts.start="node --watch server.js"
npm install express swagger-ui-express swagger-jsdoc
```

`type=module` lets us use `import`. The `--watch` option is a built-in Node feature that restarts the server every time a file changes, so there's no need for nodemon.

## 2. Create the server and endpoints

We split it into three files. `app.js` for the endpoints, `docs.js` for the documentation config, and `server.js` to start the server.

The core of `app.js` looks like this.

```js
export const app = express();
app.use(express.json());

let catatan = [{ id: 1, judul: 'Belajar OpenAPI', isi: 'Mulai dari satu endpoint' }];
let idBerikutnya = 2;

app.get('/catatan', (req, res) => res.json(catatan));
```

The data is kept in memory so we can focus on the documentation. That means the data goes back to its initial state every time the server restarts.

Endpoints that change data are protected with a simple API key.

```js
const API_KEY = process.env.API_KEY ?? 'rahasia-lokal';

function wajibApiKey(req, res, next) {
  if (req.get('x-api-key') !== API_KEY) {
    return res.status(401).json({ pesan: 'API key tidak valid' });
  }
  next();
}
```

The value `rahasia-lokal` is only for learning. On a real server, require `API_KEY` from an environment variable and don't give it a default value.

Pay attention to the status codes used. 201 when data is created, 204 when it's deleted with no response body, 400 for bad input, 401 for a wrong key, and 404 when the data doesn't exist. Good documentation lists all of these possibilities.

## 3. Define the general info and schemas

Create `docs.js`. The `components.schemas` section holds the data shapes that are used repeatedly.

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

The `Catatan` schema is `CatatanBaru` plus `id`, using `allOf`. That way you don't write the same fields twice. The `example` values show up automatically in Swagger UI, so fill them with sensible examples.

In `securitySchemes` we register that the API key is sent through the `x-api-key` header. The `apis: ['./app.js']` property tells swagger-jsdoc which file to read comments from.

## 4. Document each endpoint

Write an `@openapi` comment right above the route. Its content is YAML.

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

Two things are often got wrong. First, path parameters in OpenAPI are written `{id}`, even though Express writes `:id`. Second, YAML is very sensitive to indentation, so use spaces and stick to two spaces consistently.

For endpoints that need an API key, add this.

```yaml
security:
  - ApiKey: []
```

Because the comment sits close to the code, when you change an endpoint you will immediately see which documentation has to change with it.

## 5. Show Swagger UI

```js
app.use('/docs', swaggerUi.serve, swaggerUi.setup(spesifikasi));
app.get('/openapi.json', (req, res) => res.json(spesifikasi));
```

The first line creates the interactive page and the second one serves the raw specification for other tools.

Run `npm start`, then open `http://localhost:3000/docs`. Click the **Authorize** button and enter `rahasia-lokal`, then pick `POST /catatan`, click **Try it out** and **Execute**. You will see the request, the equivalent curl command, and the actual response.

## 6. Import into Postman

In Postman, click **Import**, paste `http://localhost:3000/openapi.json`, and choose to create a collection. All the endpoints are available right away without typing them one by one.

Then create an **Environment** named `lokal` with two variables.

- `baseUrl` set to `http://localhost:3000`
- `apiKey` set to `rahasia-lokal`

Select that environment in the top right corner. In a request, write the URL as `{{baseUrl}}/catatan`, and fill the `x-api-key` header with `{{apiKey}}`. When you later move to a staging server, you only need to switch the environment.

## 7. Write tests in Postman

Create a new collection named `Uji Catatan`, then add two requests. The first request is `POST {{baseUrl}}/catatan` with the API key header. Choose **Body**, **raw**, **JSON**, and fill in this.

```json
{ "judul": "Rapat tim", "isi": "Bahas rilis" }
```

Open the **Scripts** tab, the **Post-response** section, and fill in this.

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

The last line saves the `id` of the created note to the environment. The second request, `GET {{baseUrl}}/catatan/{{catatanId}}`, can use it.

```js
pm.test('Status 200', () => pm.response.to.have.status(200));

pm.test('Id sama', () => {
  pm.expect(pm.response.json().id).to.eql(Number(pm.environment.get('catatanId')));
});
```

Click **Run** on the collection to run both in order.

## 8. Run from the terminal with Newman

Export the collection (v2.1 format) and the environment, and save them as `uji.postman_collection.json` and `lokal.postman_environment.json`. While the server is still running, run this in another terminal.

```bash
npx newman run uji.postman_collection.json -e lokal.postman_environment.json
```

Newman exits with a failure status if any test doesn't pass, so this command can go straight into CI. Before committing the environment file, make sure it doesn't contain a real API key.

## Full Code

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

## Common Errors

**Swagger UI shows up but says "No operations defined in spec!"**
The path in `apis` is wrong, or the comment doesn't start with `/**` and `@openapi`. That path is relative to the folder where you run the command.

**`YAMLSemanticError` or an endpoint doesn't appear**
The YAML indentation is messed up. Check that endpoint's comment, and don't mix tabs and spaces.

**`req.body` is `undefined`**
`express.json()` isn't installed, or the request doesn't send the `Content-Type: application/json` header.

**Always getting 401**
The `x-api-key` header isn't sent, or the environment in Postman isn't selected.

**`{{baseUrl}}` isn't replaced**
The environment isn't active, or the variable name has a typo.

**`EADDRINUSE`**
Port 3000 is being used by another process. Stop that process or change the port in `server.js`, then update `servers` in `docs.js` to match.

## Summary

You now have a single source of documentation that lives with the code, can be tried right in the browser, can be imported into Postman, and is tested automatically through Newman. Get into the habit of changing the OpenAPI comments in the same commit as the endpoint change, so the team can always trust the documentation.

Happy trying, I hope it helps.

## References

- [OpenAPI Specification](https://swagger.io/specification/)
- [Swagger UI](https://swagger.io/tools/swagger-ui/)
- [swagger-jsdoc](https://github.com/Surnet/swagger-jsdoc)
- [Express](https://expressjs.com/)
- [Postman Learning Center](https://learning.postman.com/docs/introduction/overview/)
- [Newman](https://github.com/postmanlabs/newman)
