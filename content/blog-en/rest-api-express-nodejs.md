---
title: "Building a REST API with Express and Node.js from Scratch"
description: A step-by-step Express 5 tutorial covering routing, Node.js's built-in SQLite, Zod validation, error handling, and testing.
date: 2026-12-16
thumbnail: /blog/rest-api-express-nodejs.webp
---

Almost every frontend app needs somewhere to store data. In this tutorial we will build our own REST API for managing a task list, starting from an empty folder and ending with automated tests. Grab a cup of coffee and let's get started.

## Goal

By the end of this tutorial you will have an API with the following endpoints.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/tasks` | List tasks, can be filtered with `?done=true` |
| GET | `/tasks/:id` | Details of a single task |
| POST | `/tasks` | Add a task |
| PATCH | `/tasks/:id` | Change the title or status |
| DELETE | `/tasks/:id` | Delete a task |

The data is stored in SQLite, input is validated, and every error is returned as consistent JSON.

## Prerequisites

- Node.js 24 or newer (check with `node -v`)
- JavaScript basics, especially `async` and `await`
- A terminal and a code editor

We use `node:sqlite`, the SQLite module built into Node.js, so you don't need to install any database server.

## 1. Set up the project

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

`type=module` lets us use `import`. The `--watch` option restarts the server every time a file is saved, so you don't need nodemon.

What each package does.

- `express` for routing and middleware
- `zod` for validating input
- `helmet` for setting security headers
- `cors` so the API can be called from a frontend on another origin

The final structure looks like this.

```text
api-tugas/
|_ app.js
|_ db.js
|_ server.js
|_ app.test.js
|_ package.json
```

## 2. The first server

Create `app.js`.

```js
import express from "express";

export const app = express();

app.get("/", (req, res) => {
  res.json({ message: "API tugas jalan" });
});
```

Then `server.js`.

```js
import { app } from "./app.js";

const port = process.env.PORT ?? 3000;

app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Server jalan di http://localhost:${port}`);
});
```

The app is deliberately separated from `listen`. Later, when testing, we can import `app` and run it on a random port without clashing with a server that is already running. Since Express 5, errors from `listen` (for example when the port is in use) are passed to the callback, so don't forget to check for them.

Run `npm run dev`, then open `http://localhost:3000`.

## 3. Set up the database

Create `db.js`.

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

`CREATE TABLE IF NOT EXISTS` is safe to run repeatedly. SQLite has no boolean type, so the `done` column holds `0` or `1`. The database file location can be changed through `DB_FILE`, which is useful for testing with an in-memory database.

## 4. Read data

Add this to `app.js`.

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

Notice the `?` in the queries. That is a prepared statement. The user's values are sent separately from the SQL command, which keeps it safe from SQL injection. Never build a query by pasting user input into a string.

`req.params.id` is always a string, which is why we convert it with `Number`. If it isn't a number the result is `NaN`, no row is found, and the user gets a 404.

## 5. Validate and add data

Never trust input from outside. We build a schema with Zod.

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

`express.json()` reads the JSON body and puts it into `req.body`. This middleware has to be registered before any route that needs it. `strictObject` rejects unknown properties, so a typo like `titel` is caught right away. `parse` throws an error when the data doesn't match, and we will catch that error in Step 7.

Status `201` means new data was created successfully.

## 6. Update and delete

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

`partial()` makes every field optional, which suits PATCH since it only sends the parts that changed. Status `204` means success with no response body.

## 7. Error handling

In Express 5, errors thrown from a handler, including an `async` handler, are passed to the error middleware automatically. So you don't need to wrap every route in `try` and `catch`.

Put this after all the routes.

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

Error middleware is recognized by its number of parameters, which is four. Even though `next` is unused, don't remove it. The details of a 500 error should only be logged on the server and never sent to the user, because they can leak internals of the system. Malformed JSON already carries `status` 400 from Express, so it gets handled too.

Finally, add `helmet()` and `cors()` at the very top. In production, restrict `cors` to your frontend's domain through the `CORS_ORIGIN` variable.

## 8. Test the API

Try it manually first.

```bash
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Belajar Express"}'

curl http://localhost:3000/tasks

curl -X PATCH http://localhost:3000/tasks/1 \
  -H "Content-Type: application/json" \
  -d '{"done":true}'
```

After that, write automated tests in `app.test.js` (the contents are in the full code) using `node:test` and the built-in Node.js `fetch`. Starting the server on port `0` makes the system pick a free port. Run them with `npm test`.

## Full code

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

The `DB_FILE` variable is set before `app.js` is imported, which is why `await import` is used. Static imports always run before any other line of code.

## Common errors

**`Cannot use import statement outside a module`**. You haven't added `"type": "module"` to `package.json`.

**`EADDRINUSE: address already in use :::3000`**. The port is still used by another process. Stop the old server, or run `PORT=4000 npm run dev`.

**The body is always `undefined` and the response is 400**. The `Content-Type: application/json` header wasn't sent, or `express.json()` was registered after the routes. In Express 5, `req.body` is `undefined` when nothing fills it.

**`Missing parameter name` when using `app.get("*")`**. Express 5 requires wildcards to have a name, for example `"/*splat"`. For a 404, just use `app.use` as above.

**`No such built-in module: node:sqlite`**. Your Node.js version is too old. Upgrade to version 24.

## Summary

We built a REST API with Express 5, stored the data in SQLite, validated input with Zod, made error responses consistent, and tested it automatically. As a next step, you can add pagination, authentication, or move the database to PostgreSQL once the app starts getting used by many people.

Thanks for stopping by, I hope this helps.

## References

- [Express documentation](https://expressjs.com/)
- [Migrating to Express 5](https://expressjs.com/en/guide/migrating-5.html)
- [Error handling in Express](https://expressjs.com/en/guide/error-handling.html)
- [node:sqlite](https://nodejs.org/api/sqlite.html)
- [Node.js test runner](https://nodejs.org/api/test.html)
- [Zod documentation](https://zod.dev/)
