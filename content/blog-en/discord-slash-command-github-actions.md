---
title: Controlling GitHub Actions from Discord Through a Cloudflare Worker
description: How I built a Discord slash command that triggers a GitHub Actions workflow, with no server running 24 hours a day and no cost.
date: 2026-12-01
thumbnail: /blog/discord-slash-command-github-actions.webp
---

I have a pipeline that automatically makes short podcast videos, where the script is written by AI, the voice comes from text-to-speech, and then it is rendered with ffmpeg. At first everything ran on my laptop. The problem was that the laptop had to stay on, and I had to open a terminal every time I wanted to revise a script.

In the end I moved the pipeline to **GitHub Actions**, with **Discord** as the "remote control". I just type `/buat` or `/revisi catatan:"..."` in Discord, and 5–15 minutes later the video lands in the same channel.

## The architecture

```
Discord (slash command)
   │  POST + Ed25519 signature
   ▼
Cloudflare Worker  ──►  GitHub API: workflow_dispatch
                              │
                              ▼
                     GitHub Actions (render video)
                              │
                              ▼
                     Discord webhook (send result)
```

Why is there a Worker in the middle? Discord requires an *interaction endpoint* to reply within **3 seconds**, while rendering a video takes more than ten minutes. So the Worker only verifies the request, triggers the workflow, then immediately replies "processing". The heavy work is done by Actions.

## 1. Verify the signature from Discord

Discord signs every request. An endpoint that does not verify it is rejected when you register it. In a Worker, this takes just the built-in Web Crypto, with no library.

```js
const sig = req.headers.get("x-signature-ed25519");
const ts = req.headers.get("x-signature-timestamp");
const body = await req.text();

const key = await crypto.subtle.importKey(
  "raw", hex(env.DISCORD_PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"],
);
const valid = sig && ts &&
  await crypto.subtle.verify("Ed25519", key, hex(sig), new TextEncoder().encode(ts + body));
if (!valid) return new Response("bad signature", { status: 401 });

const it = JSON.parse(body);
if (it.type === 1) return Response.json({ type: 1 }); // PING from Discord
```

What gets verified is the combination of `timestamp + body` as raw text. That is why the body must be read with `req.text()`, not directly with `req.json()`.

## 2. Triggering the workflow

The options from the slash command are passed on as `inputs` to `workflow_dispatch`.

```js
const opt = Object.fromEntries((it.data.options || []).map((o) => [o.name, o.value]));

await fetch(`https://api.github.com/repos/${env.GH_REPO}/actions/workflows/podcast.yml/dispatches`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${env.GH_TOKEN}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "my-worker",
  },
  body: JSON.stringify({ ref: "main", inputs: { cmd: it.data.name, catatan: opt.catatan ?? "" } }),
});

return Response.json({ type: 4, data: { content: "🚀 Processing, the result arrives in about 5–15 minutes." } });
```

Two things tripped me up for a while.

- The **`User-Agent` header is required** by the GitHub API. Without it, the request is rejected.
- A *fine-grained* token with **Actions read/write** permission on a single repo is enough. Do not use a classic token that has access to all repos.

## 3. The GitHub Actions side

The workflow receives the same inputs, runs the script, then commits the "state" (the current episode, topic history) back to the repo. That way the next run knows where to continue from, without a database.

```yaml
on:
  workflow_dispatch:
    inputs:
      cmd: { type: choice, options: [buat, revisi, ulang, setuju] }
      catatan: { default: "" }

concurrency: podcast # one process at a time, the next command queues

jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: main # use the latest state, not the commit at trigger time
      - run: node scripts/auto-podcast.mjs --once="${{ inputs.cmd }}"
      - name: simpan state
        if: always()
        run: |
          git add state
          git diff --cached --quiet || { git commit -m "state: ${{ inputs.cmd }}" && git pull --rebase && git push; }
```

`concurrency` matters here. Without it, two commands arriving close together can run at the same time and produce duplicate videos. `ref: main` also matters so that a run that sat in the queue reads the newest state.

## 4. Scheduling, using Cloudflare Cron, not GitHub cron

GitHub Actions has `on: schedule`, but at peak hours its execution can be **hours late**. For content that must be ready at a certain time, that is unusable. The solution is that the same Worker also has a *Cron Trigger*, and Cloudflare cron runs on time.

```toml
# wrangler.toml — times in UTC
[triggers]
crons = ["30 23,3,9 * * *"] # 06:30, 10:30, 16:30 WIB
```

```js
export default {
  async scheduled(_event, env) {
    await fetch(/* the same workflow_dispatch, inputs: { cmd: "jadwal" } */);
  },
  async fetch(req, env) { /* the slash command above */ },
};
```

## The result

- **Rp0 cost.** The Worker is still far below the free quota, and Actions is free for public repos (private repos get a free monthly allowance of minutes).
- The laptop can be off.
- Script revisions can be done from my phone through Discord.
- If something fails, the script sends a ❌ notification along with the stage that failed to the same channel.

This **Discord → Worker → workflow_dispatch** pattern can be used for other things too, namely manual deploys, generating reports, or running any script that takes too long for regular serverless.

## Read also

- [workers.dev is blocked and Node.js fails to fetch](/blog/workers-dev-diblokir-ipv6-node)
- [Automatic lip-sync with Whisper and ffmpeg](/blog/lip-sync-video-podcast-whisper-ffmpeg)
