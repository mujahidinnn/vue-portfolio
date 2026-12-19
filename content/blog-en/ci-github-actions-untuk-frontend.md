---
title: "CI Tutorial for Frontend Projects with GitHub Actions"
description: Run install, type checks, tests, and build automatically on every pull request.
date: 2026-12-16
thumbnail: /blog/ci-github-actions-untuk-frontend.webp
---
In this tutorial you will build a CI (Continuous Integration) pipeline for a frontend project. On every pull request, GitHub installs dependencies from scratch and runs lint, type checks, tests, and build. If any of them fails, the pull request is marked red and can't be merged.

The benefit is simple. Code that only works on one computer gets caught before it reaches `main`. A file that was forgotten in a commit, a dependency that was never recorded, or a type error will show up in CI, not at deploy time.

## Prerequisites

- A GitHub repository containing an npm-based frontend project.
- Node.js 24 LTS and Git on your computer.
- Admin access to the repository, to set up branch protection rules.

The example below uses Vite with React and TypeScript, but the pattern is the same for Vue or Svelte.

## 1. Set up the project

```bash
npm create vite@latest web -- --template react-ts
cd web
npm install
npm i -D vitest
git init -b main
```

Vite creates the project, then Vitest is added as the test runner. If you already have a project and repository, just make sure `package-lock.json` is committed and `node_modules` is listed in `.gitignore`.

## 2. Tidy up the scripts in package.json

CI should call scripts that you can also run yourself. Adjust the `scripts` section.

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "typecheck": "tsc -b",
    "test": "vitest run",
    "preview": "vite preview"
  }
}
```

Leave the `lint` script as your project has it (it can be `oxlint` or `eslint .`). `typecheck` checks types without producing a bundle. `vitest run` runs the tests once and exits, unlike `vitest`, which keeps watching for file changes.

## 3. Add one test

Create `src/format.ts`.

```ts
export const formatRupiah = (nilai: number) => `Rp${nilai.toLocaleString("id-ID")}`;
```

Then `src/format.test.ts`.

```ts
import { expect, test } from "vitest";
import { formatRupiah } from "./format";

test("separates thousands with a dot", () => {
  expect(formatRupiah(15000)).toBe("Rp15.000");
});
```

Vitest exits with a failure status if it finds no test file at all, so at least one test is required. Now run all the checks on your computer.

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

If everything passes here, you have a clear baseline. A failure in CI later means there is an environment difference or a file left behind.

## 4. Create the workflow

Create the file `.github/workflows/ci.yml`.

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```

`on` sets the triggers. Every pull request, and every push to `main`. `permissions` limits the automatic token to reading the repository contents, because these checks don't need to write anything. The `build` job runs on a fresh, empty Ubuntu machine every time.

`actions/checkout` fetches the code, while `actions/setup-node` installs Node.js. The `cache: npm` option stores the npm download cache keyed on the lockfile contents, so later installs are faster. This cache is not `node_modules`, so `npm ci` still runs. The `npm ci` command installs exactly what `package-lock.json` says and fails if the lockfile doesn't match.

Each `run` is one step. If one step fails, the steps after it are not run.

## 5. Push and open a pull request

Create an empty repository on GitHub, then connect it.

```bash
git add .
git commit -m "ci: add workflow"
git remote add origin git@github.com:your-account/web.git
git push -u origin main
git switch -c fitur/coba-ci
```

Change something, commit, push that branch, then open a pull request. At the bottom of the pull request page the `build` check will appear. Click it to see the log of each step. Also try breaking the test on purpose (change `Rp15.000` to another value) so you know what a failure looks like.

## 6. Manage build configuration

A Vite app often needs values such as an API address. On GitHub, open **Settings > Secrets and variables > Actions**, add the variable `VITE_API_URL`, then use it in the build step.

```yaml
      - run: npm run build
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
```

Use `vars` for public values and `secrets` for sensitive values such as deploy tokens. Remember that anything prefixed with `VITE_` gets embedded in the bundle and can be read by users, even if the source is `secrets`. Secrets are also not given to workflows from pull requests that come from forks.

## Final version

The full workflow below adds three things, which are cancelling outdated runs, a time limit, and saving the build output.

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
      - uses: actions/upload-artifact@v7
        with:
          name: dist
          path: dist/
          retention-days: 7
```

`concurrency` cancels the old run on the same branch when you push again. `timeout-minutes` prevents a stuck job from running for hours. The `dist` artifact can be downloaded from the run page to inspect the build output.

## 7. Require it before merging

A workflow alone only gives a signal. To make it actually block merges.

1. Open **Settings > Rules > Rulesets**, then create a new branch ruleset.
2. Set its status to **Active** and target the default branch.
3. Enable **Require a pull request before merging**.
4. Enable **Require status checks to pass**, then add `build`.

The check name follows the job name, and only shows up in the search list after it has run at least once. Whether rulesets are available on private repositories depends on the GitHub plan you use.

## Common errors

**`npm ci` fails. The lockfile is out of sync or missing.** Run `npm install` on your computer and commit `package-lock.json`.

**Module not found, even though it works on your computer.** Linux runners are case-sensitive. `import Tombol from "./tombol"` fails if the file is `Tombol.tsx`.

**`Missing script: "typecheck"`.** The name in the workflow must match the one in `package.json`. Add the script, or use `npm run typecheck --if-present` if it is truly optional.

**The job never finishes.** The test script is still in watch mode or is running a server. Make sure you use `vitest run`.

**The workflow doesn't show up at all.** Check that the file location is `.github/workflows/`, and that the YAML indentation uses spaces.

## Summary

You now have CI that installs dependencies cleanly, runs lint, typecheck, tests, and build, and then becomes a merge requirement. Start from this small pipeline. Add other steps only when there is a real problem you want to prevent, and keep it fast so people don't avoid it.

## References

- [GitHub Docs, GitHub Actions](https://docs.github.com/en/actions)
- [GitHub Docs, Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [actions/checkout](https://github.com/actions/checkout)
- [actions/setup-node](https://github.com/actions/setup-node)
- [GitHub Docs, About rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [npm ci](https://docs.npmjs.com/cli/commands/npm-ci)
- [Vitest, Command Line Interface](https://vitest.dev/guide/cli)
