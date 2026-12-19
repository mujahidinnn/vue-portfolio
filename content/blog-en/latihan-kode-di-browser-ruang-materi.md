---
title: Running Code Exercises Directly in the Browser, No Execution Server
description: How Ruang Materi runs and checks learners' code in a sandboxed iframe and Web Worker, plus a final exam graded in the database.
date: 2026-12-01
thumbnail: /blog/latihan-kode-di-browser-ruang-materi.webp
---

Ruang Materi is an Indonesian-language coding learning platform that I built with Astro, React, and Supabase. Every chapter has code exercises, where learners write HTML/CSS, JavaScript, Express, Python, PHP, even MikroTik commands, then press **Periksa** (Check) and immediately know whether their code passes.

The easiest choice is to send the code to a server and run it in a container. But that means cost, queues, and the security risk of other people's code running on my machine. So I chose another way. **All code runs in the learner's own browser**, inside a sandbox. The only thing still graded on the server is the one thing that really has to be trustworthy, the final exam.

## 1. A sandboxed iframe without same-origin

Every time code runs, I build a complete HTML document and put it into an iframe through `srcdoc`. The iframe is only given `allow-scripts`, without `allow-same-origin`. As a result the iframe has a `null` origin, which means scripts inside it run, but cannot read the cookies, localStorage, or login session of the parent page.

```ts
const nonce = crypto.randomUUID();
const frame = previewEl ?? document.createElement("iframe");
frame.setAttribute("sandbox", "allow-scripts");
frame.hidden = true;
document.body.appendChild(frame);

window.addEventListener("message", onMessage);
frame.srcdoc = buildSandboxDoc({ kind, files, setup, tests, nonce });
```

Communication back goes only through `postMessage`. A message is accepted if `e.source` is that iframe **and** it carries the same `nonce` as the current run. That way, a result from an old run that arrives late is not mixed up with the new run.

```ts
const onMessage = (e: MessageEvent) => {
  if (e.source !== frame.contentWindow) return;
  if (e.data?.nonce !== nonce) return;
  if (e.data.ready) return arm(3000);
  finish({ logs: e.data.logs ?? [], results: e.data.results ?? [], error: e.data.error });
};
```

For HTML/CSS exercises, this iframe also serves as the preview the learner sees. For other kinds, the iframe is hidden and discarded when done.

## 2. A worker inside the iframe, and two layers of time limits

The main enemy of a browser runner is `while (true) {}`. If a loop like that runs on the page thread, the tab freezes immediately. That is why JavaScript and Express exercises run in a **Web Worker** created from a Blob inside the iframe.

```js
const w = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: "text/javascript" })));
w.onmessage = (e) => post(e.data);
w.onerror = (e) => { e.preventDefault(); post({ logs: [], results: [], error: e.message }); };
```

The parent page sets a 3 second timer. When time runs out, the iframe's `srcdoc` is emptied. Replacing the document also kills the worker inside it, so a runaway loop really stops.

There are still cases where code has to run on the page thread, for example DOM exercises. For that there is a second layer. Before running, the learner's code is passed through `guardLoops`, which inserts a call to `__lp()` at the start of every `for`, `while`, and `do` body. Strings, template literals, and comments are skipped.

```ts
const start = Date.now();
g.__lp = () => {
  if (Date.now() - start > p.limit) throw new Error("Kode berjalan terlalu lama");
};
```

The limit inside the sandbox (2.5 seconds) is deliberately shorter than the limit on the parent page (3 seconds), so a loop gets the chance to throw a clean error before being cut off by force. This guard targets loops with curly braces, with no need for a full parser.

## 3. Checking answers, tests as expressions

Every exercise has a list of tests shaped like `{ name, check }`. `check` is an expression that must evaluate to `true` after the learner's code has run. The sandbox engine runs the setup, then the learner's code, then each test one by one.

```ts
const err = load(p.setup) ?? load(p.code);
if (err !== undefined) return { logs, results: [], error: msg(err) };
if (p.web) await new Promise((r) => setTimeout(r, 50)); // give async rendering some time

for (const t of p.tests) {
  const e = load(`globalThis.__check = (async () => (${t.check}))();`);
  if (e !== undefined) { results.push({ name: t.name, pass: false, error: msg(e) }); continue; }
  results.push({ name: t.name, pass: (await g.__check) === true });
}
```

`load` runs code as a *classic script*, not `eval`. The reason is that classic scripts share the global lexical scope, so a `const total = ...` written by the learner is still visible to the following tests. All `console.log` calls are also redirected into a `logs` array so they can be shown in the output panel.

One small detail that once caused a bug. Data inserted into `<script>` has its `<` character escaped. Without that, learner code containing `</script>` could close the harness early.

## 4. Python and PHP, still in the browser, through WebAssembly

Python runs with **Pyodide**, and PHP with **php-wasm**, both in a worker inside the same iframe. The problem is that downloading the runtime can take more than ten seconds. If the 3 second timer applied right away, the first exercise would always fail.

The solution is to make the initial timer for Python/PHP 60 seconds. Once the runtime is ready, the worker sends a `{ ready: true }` message, and the parent page resets the timer to 3 seconds. So what is counted is the learner's code time, not the download time.

For Python, the iframe is also reused while the page stays open so that Pyodide only needs to be loaded once. To keep a previous run from polluting the next one, every run uses fresh `globals` and the contents of `builtins` are restored to their initial state. The `input()` function is deliberately replaced with one that throws the message "input() tidak tersedia di latihan ini" (input() is not available in this exercise), because there is no interactive keyboard in the sandbox.

## 5. The final exam, graded in the database, not in the browser

For exercises, I accept the fact that the tests are public. In the database, a `code_progress` row only means "has been run and passed", not proof. A learner who wants to cheat on an exercise only hurts themselves.

The final exam is different, because its result becomes a certificate. Here the answer key is **never sent to the browser**. All the logic lives in a `security definer` Postgres function on Supabase.

- `start_exam_attempt` picks random questions from the question bank, shuffles the option order per question, then stores that order in the attempt row along with the deadline.
- `exam_attempt_questions` returns the questions and options in the already shuffled order, without the key.
- `submit_exam_attempt` receives answers as the **positions of the displayed options**, then maps them back to the original key.

```sql
if now() > a.deadline + public.exam_grace() then
  raise exception 'Waktu ujian sudah habis' using errcode = 'P0001';
end if;

-- The answer is the displayed position; option_orders maps it to the key.
select count(*) filter (
  where (a.option_orders -> q.id::text ->> (p_answers ->> q.id::text)::int)::int = q.answer
), count(*) into correct, total
from public.exam_questions q where q.id = any(a.question_ids);
```

This function also locks the attempt row with `for update`, rejects answers for questions that are not part of that attempt, and rejects duplicate submissions. The timer in the browser is only a display, since its countdown is taken from the difference to the server deadline, so a phone with the wrong clock still submits on time, and what truly decides is still `now()` in the database.

## The result

- **There is no code execution server.** Six kinds of exercises (web, JS, Express, Python, PHP, MikroTik) run in the learner's browser.
- The worker, the timer on the parent page, and the loop guard keep the tab safe from loops that never end.
- Learner code cannot touch the login session, because the iframe has a `null` origin.
- The exam that decides the certificate is graded in Postgres, with an answer key that never leaves for the client.

The biggest lesson for me was separating what needs to be trusted from what does not. Exercises only need to be "honest with yourself", so they can live entirely on the client. The exam has to resist cheating, so its logic moves to a place the learner cannot touch. You can try the result at [ruang-materi.my.id](https://ruang-materi.my.id).

## Read also

- [Local-First Apps Without a Backend, IndexedDB, Dexie, and Encrypted Backups](/blog/aplikasi-local-first-tanpa-backend-dexie)
- [Ruang Materi, Turning Slide Decks into Online Classes](/blog/ruang-materi-dari-slide-ke-kursus-online)
