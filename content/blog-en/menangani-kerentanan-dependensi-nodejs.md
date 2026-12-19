---
title: "My Node.js Project Has Vulnerabilities, What Should I Do?"
description: Reading npm audit results, setting priorities, updating transitive dependencies, and setting up automated checks.
date: 2026-12-16
thumbnail: /blog/menangani-kerentanan-dependensi-nodejs.webp
---
`npm install` finishes, and then you see something like "5 vulnerabilities". In this tutorial you will learn to read that warning, decide which ones are urgent, fix them without breaking the app, and set up automated checks.

A vulnerability warning does not always mean your app can be attacked. On the other hand, ignoring all of them is dangerous too. What you need is a clear flow, which is look, assess, fix, verify, then prevent.

## Prerequisites

- Node.js 24 LTS and npm.
- A project with `package.json` and `package-lock.json`.
- Git, so every change can be reverted.

In the examples below, `nama-paket` stands in for the package name that appears in your report.

## 1. Start from a clean state

```bash
git status
git switch -c fix/dependensi
npm ci
npm test --if-present
npm run build --if-present
```

Create a dedicated branch and make sure tests and the build pass before changing anything. That way, if something breaks after the update, you know the update is the cause. `npm ci` installs the exact versions in the lockfile.

If the project has no lockfile yet, create one with `npm install --package-lock-only`, because `npm audit` needs it.

## 2. Read the audit results

```bash
npm audit
npm audit --json > audit.json
```

`npm audit` sends your list of dependencies to the registry, then shows the packages that match security advisories. The report looks roughly like this.

```text
nama-paket  <2.1.4
Severity: high
Short description of the problem - advisory link
fix available via `npm audit fix`
node_modules/nama-paket
  paket-induk  *
  Depends on vulnerable versions of nama-paket
```

Look at five things, which are the affected version range, the severity (`low`, `moderate`, `high`, `critical`), the advisory link, whether a fix is available, and which packages depend on it. Open the advisory link. It explains which function or configuration is vulnerable, and which version has the fix. The JSON file is useful if the report is long or you want to process it. Delete it when you are done so it does not get committed.

## 3. Find where the package comes from

```bash
npm ls nama-paket
npm explain nama-paket
```

`npm ls` shows the dependency tree leading to that package, while `npm explain` explains why the package is installed. The result decides how to fix it.

- **Direct dependency.** listed in `package.json`, and you can update it yourself.
- **Transitive dependency.** brought in by another package, so updating it depends on the version range the parent package allows.

## 4. Set priorities

```bash
npm audit --omit=dev
```

This command ignores `devDependencies`, so what remains are the packages that ship to production. Then answer three questions.

1. Does the package run in production, or is it only a build and test tool?
2. Is the vulnerable function actually called?
3. Can user input reach that function?

A vulnerability in a parser that processes user uploads is far more urgent than one in a tool that only runs on a developer's computer. Still, do not assume dev dependencies are always safe, because build tools have access to code and secrets on the CI machine. Severity is a starting point, and the context of your app decides the order.

## 5. Fix it the safest way first

Try the automatic update within the version range that is already allowed.

```bash
npm audit fix --dry-run
npm audit fix
git diff package.json package-lock.json
```

`--dry-run` shows the plan without changing anything. After that, read the diff so you know what changed.

If some remain and the package is a direct dependency, raise its version explicitly.

```bash
npm outdated
npm view nama-paket versions
npm install nama-paket@^2.1.4
```

`npm outdated` compares the installed version with the latest version. If the update crosses a major version, read the changelog or migration guide first, because the API may change.

`npm audit fix --force` can install a new major version, and even downgrade the parent package. Do not run it without checking the plan.

## 6. Force a transitive version with overrides

Sometimes the fixed version already exists, but the parent package still asks for the old one. Use `overrides` in `package.json`.

```json
{
  "overrides": {
    "nama-paket": "^2.1.4"
  }
}
```

If you only want it to apply to one parent.

```json
{
  "overrides": {
    "paket-induk": {
      "nama-paket": "^2.1.4"
    }
  }
}
```

Then apply and check.

```bash
npm install
npm ls nama-paket
```

`npm ls` should show the new version marked `overridden`. Remember that you are forcing the parent package to use a version it may never have tested, especially if the major version differs. Note the reason in the commit message, and remove the override once the parent package releases an update.

If no fixed version exists yet, consider disabling the affected feature, validating or limiting input before it reaches that package, or replacing it with another package.

## 7. Verify

```bash
npm ci
npm test --if-present
npm run build --if-present
npm audit --omit=dev
```

Reinstalling from the lockfile makes sure the result can be reproduced on another machine. Tests and the build make sure the app still works. Also try the features that use the package manually, then commit `package.json` and `package-lock.json` together.

## 8. Check the Node.js runtime

Node.js itself also gets security releases, and `npm audit` does not check them. Use an LTS version that is still supported and record it in the project.

```json
{ "engines": { "node": ">=24" } }
```

```bash
echo "24" > .nvmrc
node -v
```

`engines` only produces a warning, unless you add `engine-strict=true` in `.npmrc`. Update the Docker base image and the Node version in CI as well.

## Final version, automation

Create `.github/dependabot.yml`.

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    groups:
      minor-dan-patch:
        update-types: [minor, patch]
```

Then `.github/workflows/audit.yml`.

```yaml
name: Audit

on:
  pull_request:
  schedule:
    - cron: "0 1 * * 1"

permissions:
  contents: read

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      - run: npm audit --omit=dev --audit-level=high
```

Dependabot opens update pull requests every week, and `groups` merges small updates so they do not flood you. Also enable Dependabot alerts in the repository settings. The audit workflow only fails if there are `high` or `critical` findings in production dependencies. The weekly schedule matters because new advisories can be published even when your code has not changed. `--ignore-scripts` prevents package install scripts from running in this job.

## Common errors

**`ENOLOCK`.** The lockfile is missing. Run `npm install --package-lock-only`.

**`ERESOLVE unable to resolve dependency tree`.** There is a peer dependency conflict. Read which packages clash and update them together. Avoid `--force` as a shortcut.

**`EOVERRIDE`.** An override for a direct dependency does not match the spec in `dependencies`. Make the versions the same, or write `"$nama-paket"` as the override value.

**The warning is still there after `audit fix`.** The parent package restricts the version. Look at `npm explain`, then update the parent or use `overrides`.

## If the package is malicious, not just vulnerable

A package that was deliberately infiltrated with malicious code is a different story. Updating alone is not enough. Assume the machine that installed it is already exposed, which means removing the package, following the instructions in the advisory, and rotating all tokens and keys stored on that machine and in CI.

## Summary

Read the advisory, find where the package comes from, prioritize by real exposure, fix it the lightest way first, verify with tests and the build, then automate. Done routinely, the updates stay small and much easier to handle.

## References

- [npm audit](https://docs.npmjs.com/cli/commands/npm-audit)
- [package.json, overrides](https://docs.npmjs.com/cli/configuring-npm/package-json#overrides)
- [npm explain](https://docs.npmjs.com/cli/commands/npm-explain)
- [GitHub Advisory Database](https://github.com/advisories)
- [GitHub Docs, Dependabot](https://docs.github.com/en/code-security/dependabot)
- [Node.js, Release schedule](https://nodejs.org/en/about/previous-releases)
