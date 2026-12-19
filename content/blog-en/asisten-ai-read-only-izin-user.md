---
title: "A Read-Only AI Assistant That Answers With User Permissions and Never Changes Data"
description: How I built an AI assistant in the StockDesk inventory dashboard that only reads data through the user's own session and links to the right page.
date: 2026-12-01
thumbnail: /blog/asisten-ai-read-only-izin-user.webp
---

StockDesk, the warehouse management app I built, has many pages, namely goods receipt, putaway, pick list, transfer, stock opname, and valuation. Everyday questions like "which warehouses hold this SKU?" or "how many sales orders are still open this week?" can actually be answered, but the user has to know which page to open and which filters to set.

I added a prompt bar to the Dashboard that accepts plain language questions. I set two requirements from the start. The assistant **must not see data the user is not allowed to see**, and the assistant **must not change anything**. Stock in StockDesk only changes through a ledger that cannot be edited, and I did not want a shortcut around that through AI.

## The architecture

```
Prompt bar (React)
   │  POST + user JWT
   ▼
Edge Function ai-command (Supabase)
   │  function calling
   ▼
Gemini  ◄──►  read tools  ──►  Postgres (client with the user JWT, RLS applies)
   │
   ▼
Answer: text + navigation buttons + choices
```

All the logic lives in one Edge Function, `ai-command`. The model never touches the database directly. It can only ask for one of the *tools* in the catalog, and the Edge Function runs the query. The result is sent back to the model, and the loop continues until the model answers with text.

## 1. Queries use the user JWT, not the service role

This is the most important part. The Edge Function creates two Supabase clients. One uses the service role for internal work (saving chat history), and the other forwards the `Authorization` header from the browser.

```ts
const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
  global: { headers: { Authorization: authHeader } },
});
const { data: { user: caller } } = await callerClient.auth.getUser();
if (!caller) return jsonResponse({ error: "Invalid session" }, 401);

// ...
runReadTool: (name, args) => runReadTool(callerClient, name, args),
```

Every read tool receives `callerClient`. That means every query goes through the same Row Level Security as the regular pages. For example, pricing data in StockDesk lives in a separate table that the Warehouse Worker role cannot read. If a Worker asks about asset value, the `overview` tool calls the `dashboard_summary` RPC with their own session, and the money figures simply do not come out. I did not have to rewrite the permission rules in the AI code, because the rules already exist in Postgres.

## 2. A tool catalog that only reads

Tools are defined once in `_shared/aiCatalog.ts` with a Zod schema. This file is shared by the Edge Function and the browser. Each tool has a `feature`, which is the feature the user must be able to read before the tool is handed to the model.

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

Before calling the model, the Edge Function checks the user's permission per feature through the `has_permission` RPC, then filters the tool list.

```ts
await Promise.all(features.map(async (f) => {
  const { data } = await callerClient.rpc("has_permission", { p_feature_key: f, p_action: "read" });
  if (data === true) readable.add(f);
}));
const tools = AI_TOOLS.filter((t) => !t.feature || readable.has(t.feature));
```

So the model does not even know a `goods_receipts` tool exists if the user has no access to goods receipt. The Zod schema is also converted to JSON Schema for the Gemini *function declaration*, so one definition serves two purposes. The declaration to the model and the argument validation.

## 3. Making sure it is read-only

Being read-only here does not depend on instructions to the model. There are several layers.

- **There are no write tools.** `readTools.ts` contains only `select` and one read RPC. If the model invents a tool name, the loop rejects it with `tool X is not available`.
- **Tool names are checked twice.** The loop only runs tools in the `allowed` set, which is the result of the permission filter above.
- **Arguments are validated.** Arguments that fail Zod are returned to the model as an error. If the same tool fails twice, the loop stops and explains what data is missing.
- **The database remains the last guard.** Even if there is a bug in the AI code, queries run with the user JWT, so RLS and triggers still apply.

The loop itself is limited to 5 steps. Read tools within one turn run in parallel because they have no side effects.

```ts
const MAX_STEPS = 5;

for (let step = 0; step < MAX_STEPS; step++) {
  const res = await deps.callModel(h);
  const calls = res.calls ?? [];
  if (!calls.length) return finish(res.text ?? "");
  // Read tools only look things up, so one turn's reads run side by side.
  await Promise.all(calls.map(async (call, i) => { /* check, validate, run */ }));
  h.push({ role: "tool", results });
}
return finish(TOO_COMPLEX[deps.lang]);
```

## 4. Linking to the right page

When a user asks for something that changes data, for example "receive goods from supplier A", the assistant explains the steps and then calls the `navigate` tool. The model is not allowed to write URLs. It only picks a page key from the `NAV` table.

```ts
export const NAV: Record<string, { path: string; feature: string | null }> = {
  receipts: { path: "/inbound/receipts", feature: "goods-receipt" },
  transfers: { path: "/transfers", feature: "stock-transfer" },
  valuation: { path: "/valuation", feature: "valuation" },
  // ...
};
```

Pages whose feature the user cannot read are filtered out too. If the model tries anyway, the loop replies "the valuation page is not available to this user; do not offer a button for it". There is one more check in the browser before a link becomes a button.

```ts
export function isSafePath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return false;
  return SAFE_PATHS.has(path.split(/[?#]/)[0]);
}
```

For ambiguous requests, for example a SKU name that matches several products, there is an `ask_choice` tool that stops the loop and shows the options as buttons.

## 5. Other guardrails

- **The topic is limited** through the system prompt. StockDesk matters only. Tool results are marked as data, not instructions.
- **Output is filtered.** An answer that contains a code block or is longer than 1500 characters is replaced with a refusal sentence.
- **Injection patterns are only flagged**, not blocked. Prompts such as "ignore previous" are stored with a flag for evaluation.
- **A daily quota per user** is counted in Postgres through the `ai_consume_quota` function (default 30 prompts per day in the Jakarta time zone), and conversation history is deleted automatically after 30 days by pg_cron.
- **History does not replay tool results.** Old turns are sent to the model as text only, so data from earlier sessions does not carry over.
- **Model fallback.** `GEMINI_MODEL` can hold several models. If one model replies with 429 or 503, the request moves to the next model, as long as it is still under the 25 second time limit.

## A short comparison with WorkDesk

In another project, WorkDesk, I also built an AI command bar with the same read pattern. Gemini reads through the user's own session. The difference is that there the AI may prepare write actions such as creating a task. The action shows up as a card first, risky actions always wait for a user click, and payroll, roles, and accounts are never handled by the AI. For the warehouse I chose to be stricter. Zero write actions, because every stock change must be recorded in the ledger with a clearly responsible person.

## Lessons

- **The best permission is one that already exists.** Forwarding the user JWT makes the AI follow RLS automatically, with no duplicated rules.
- **Limit what the model sees, not only what it may do.** Tools and pages that must not be accessed are never sent to the model.
- **The model picks a key, and code builds the URL.** That way no strange link can be slipped in through a prompt.
- **Do not trust instructions to the model as a safeguard.** The system prompt helps, but what really protects is the tool catalog, validation, and the database.

## Read also

- [Supabase RLS and Enforcing Permissions in the Database, Not Just the UI](/blog/supabase-rls-permission-di-database)
