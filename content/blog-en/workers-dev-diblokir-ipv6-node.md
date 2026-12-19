---
title: "workers.dev Won't Open and Node.js Fails to Fetch, Two Network Problems During Deploy"
description: My experience moving a dashboard from Cloudflare Workers to Vercel because the workers.dev domain was blocked at the DNS level, and fixing Node.js failing to connect because of IPv6.
date: 2026-12-01
thumbnail: /blog/workers-dev-diblokir-ipv6-node.webp
---

I built a small dashboard to monitor all my content automation projects, with GitHub Actions status plus links to Discord, YouTube, and other services on one page. I first deployed it to Cloudflare Workers. There I ran into two network problems that turned out to have nothing to do with the code.

## Problem 1, `*.workers.dev` is blocked by DNS

The deploy succeeded. But when I opened the URL `nama-proyek.akun.workers.dev` from my home internet, what showed up was a **block page** from the provider.

The cause is that many DNS providers in Indonesia block the whole `workers.dev` domain, because that free subdomain is often abused. The app itself did nothing wrong.

Here is how to confirm it.

```bash
# Default provider DNS
nslookup nama-proyek.akun.workers.dev

# Compare with public DNS
nslookup nama-proyek.akun.workers.dev 1.1.1.1
```

If the two results differ (the provider DNS points to the IP of a block page), the problem is in DNS.

**The fix is to not depend on a free shared subdomain.** There are two options.

1. Attach a **custom domain** to the Worker, for example `dash.domainmu.com`.
2. Move hosting. I chose this one. I moved the dashboard to **Vercel** with a subdomain of my own domain, because my portfolio is already on Vercel and the settings end up in one place.

The lesson is that for anything other people will open (clients, coworkers, or yourself from a different network), **use your own domain**. Free shared subdomains such as `workers.dev`, `vercel.app`, or `netlify.app` can get blocked because of what other users do.

## Problem 2, Node.js fails to fetch while the browser works fine

The second problem showed up on my laptop. `wrangler` and other Node scripts often failed with errors like the following.

```
Error: connect ETIMEDOUT
TypeError: fetch failed
```

Yet the same website opened normally in the browser.

The cause is that my network **gets an IPv6 address, but the IPv6 route is broken**. Modern browsers use *Happy Eyeballs*, which tries IPv6 and IPv4 almost at the same time and uses whichever succeeds first, so the problem goes unnoticed. Node.js, depending on the version, may try the IPv6 address first and wait until it times out.

Here is how to check.

```bash
curl -6 -m 5 https://api.github.com   # fails / times out
curl -4 -m 5 https://api.github.com   # succeeds
```

**The fix is to tell Node to prefer IPv4.** No code changes are needed, just an environment variable.

```bash
export NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"
```

- `--dns-result-order=ipv4first`. DNS results are sorted with IPv4 addresses first.
- `--no-network-family-autoselection`. Turns off the automatic choice between IPv4 and IPv6 in newer Node versions, so the order above is really used.

Put that line in `~/.bashrc` or `~/.zshrc` so it applies to every Node-based tool. `wrangler`, `vercel`, `npm`, and your own scripts.

Note that this is a **client-side** fix, specific to networks with a broken IPv6. If you move to a network with normal IPv6, this option is safe to leave in place because IPv4 still works.

## Summary

| Symptom | Cause | Fix |
|---|---|---|
| `*.workers.dev` shows a block page | The provider DNS blocks the shared domain | Custom domain, or move hosting with your own domain |
| Node `fetch failed` / `ETIMEDOUT`, browser works | Broken IPv6 route, Node tries IPv6 first | `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"` |

Neither one was a bug in the code. It reminded me that when something "works here but not there", I should check the network before taking the app apart.

## Read also

- [Automatic lip-sync with Whisper and ffmpeg](/blog/lip-sync-video-podcast-whisper-ffmpeg)
- [Controlling GitHub Actions from Discord](/blog/discord-slash-command-github-actions)
