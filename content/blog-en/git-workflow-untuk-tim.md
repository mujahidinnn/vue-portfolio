---
title: "Git Workflow for Teams, from Branch to Merge"
description: A practical guide to a Git workflow for small teams, from branches and tidy commits to pull requests and resolving conflicts
date: 2026-12-16
thumbnail: /blog/git-workflow-untuk-tim.webp
---

Working alone with Git is easy. `add`, `commit`, `push`, done. Trouble starts when two or three people change the same project. Suddenly some code goes missing, the `main` branch won't run, and the commit history reads "fix", "fix again", "really fixed this time".

In this tutorial we will use a simple and widely used flow called GitHub Flow. `main` is always ready to release, every piece of work lives on a short branch, and it gets merged through a pull request.

## Goals

After following this tutorial, you will be able to do the following.

- create branches and commits that other people can read easily
- open, review, and merge pull requests
- sync branches and resolve conflicts without panic
- undo mistakes safely

## Setup

- Git 2.28 or newer (`git --version`)
- a GitHub account
- a terminal and a code editor

Install Git on Ubuntu with `sudo apt install git`, on macOS with `brew install git`, and on Windows through the Git for Windows installer.

## 1. Initial configuration

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase true
git config --global fetch.prune true
```

Your name and email are attached to every commit, so fill them in correctly. `pull.rebase true` makes `git pull` place your local commits on top of the latest commits, without creating unnecessary merge commits. `fetch.prune true` cleans up references to branches that were already deleted on the server.

To push without typing a password, create an SSH key.

```bash
ssh-keygen -t ed25519 -C "you@example.com"
cat ~/.ssh/id_ed25519.pub
```

Copy the output to GitHub under Settings, SSH and GPG keys, New SSH key. Then test it with `ssh -T git@github.com`.

## 2. Create a repository

Create an empty repository on GitHub named `latihan-tim` (without a README). Then on your computer.

```bash
mkdir latihan-tim
cd latihan-tim
git init
printf 'node_modules/\ndist/\n.env\n' > .gitignore
echo "# Latihan Tim" > README.md
git add .gitignore README.md
git commit -m "chore: initialize project"
git remote add origin git@github.com:USERNAME/latihan-tim.git
git push -u origin main
```

Replace `USERNAME` with your GitHub username. The `.gitignore` file should exist from the start, especially for `.env`. A secret that has already been committed stays in the history even if you delete the file, so the only safe way out is to replace the secret.

Other team members only need to be invited through Settings, Collaborators, and then run `git clone`.

## 3. Create a branch for every piece of work

Always start from the latest `main`.

```bash
git switch main
git pull
git switch -c feat/halaman-kontak
```

Agree on a naming pattern in the team, for example `feat/` for features, `fix/` for bug fixes, and `chore/` for maintenance. Keep branches small and short-lived. A branch that lives for weeks almost always ends in a big conflict.

`git switch -c` creates a new branch and switches to it in one step.

## 4. Small commits with clear messages

Create a new file, then check it before committing.

```bash
echo "Email: halo@example.com" > KONTAK.md
git status
git add KONTAK.md
git diff --staged
git commit -m "feat: add contact page"
```

`git diff --staged` shows exactly what will go into the commit. It is the cheapest way to catch a stray `console.log` or password. For a file that holds several unrelated changes, `git add -p` lets you pick them piece by piece.

The message format above follows Conventional Commits, which is `type: summary`. Some commonly used types.

- `feat` for a new feature
- `fix` for a bug fix
- `docs` for documentation
- `refactor` for cleanup that doesn't change behavior
- `chore` for configuration and maintenance

A commit should hold one logical change. If you need the word "and" in the summary, it is probably two commits.

## 5. Push and open a pull request

```bash
git push -u origin feat/halaman-kontak
```

Open the repository page on GitHub and click **Compare & pull request**. Fill the description with three things.

```markdown
## What changed
Added a contact page.

## Why
Visitors have no way to reach us yet.

## How to test
Open KONTAK.md and make sure the email shows up.
```

To make this template appear automatically, save it in `.github/pull_request_template.md`.

If you use the GitHub CLI, everything can be done from the terminal with `gh pr create --fill`.

## 6. Review

The reviewer opens the **Files changed** tab, leaves comments on specific lines, then chooses **Approve** or **Request changes**. When reviewing, focus on what has impact, meaning whether the change is correct, whether a case was missed, and whether other people can understand it. Leave spacing and semicolons to a formatter.

If there are revisions, just commit on the same branch and `git push`. The pull request updates along with it.

## 7. Sync the branch and resolve conflicts

Let's create a conflict on purpose. Suppose your teammate changes `main`.

```bash
git switch main
echo "# Latihan Tim Frontend" > README.md
git commit -am "docs: change title"
git push
```

Then on your branch, the same line is also changed.

```bash
git switch feat/halaman-kontak
echo "# Latihan Tim Kontak" > README.md
git commit -am "docs: change title for contact"
git fetch origin
git rebase origin/main
```

Git will stop and mark the clashing part in `README.md`.

```text
<<<<<<< HEAD
# Latihan Tim Frontend
=======
# Latihan Tim Kontak
>>>>>>> (commit kamu)
```

Note that during a rebase, the `HEAD` section is the content from `main`, while the lower section is your own commit being replayed. Edit the file until it says what you want, remove all the markers, then.

```bash
git add README.md
git rebase --continue
git push --force-with-lease
```

If you get confused midway, `git rebase --abort` restores the state from before the rebase.

Rebase rewrites commits, so a normal push will be rejected. `--force-with-lease` is safer than `--force` because it fails if someone else has already pushed new commits to that branch. A mandatory team rule. Don't rebase a branch that is worked on together, let alone `main`.

## 8. Merge and tidy up branches

Once approved, click **Squash and merge**. All commits in the pull request are condensed into one, which keeps the `main` history tidy. One pull request, one commit. Make sure the title follows the commit format.

Then clean up.

```bash
git switch main
git pull
git branch -D feat/halaman-kontak
```

We use `-D` because after a squash, Git doesn't recognize the old branch as merged. Make sure the pull request has actually been merged before deleting.

The branch on GitHub can be deleted with the **Delete branch** button.

## 9. Protect the main branch

Verbal agreements are easy to forget. On GitHub, open Settings, Rules, Rulesets, create a branch ruleset for the default branch, then enable the following.

- Require a pull request before merging, with at least one approval
- Require status checks to pass, if you already have CI
- Block force pushes

That way nobody can push straight to `main`, including by a typo.

## The Full Flow for Daily Use

```bash
git switch main
git pull
git switch -c feat/nama-fitur

# do the work, then
git add -p
git commit -m "feat: summary of the change"

# sync before pushing
git fetch origin
git rebase origin/main
git push -u origin feat/nama-fitur
gh pr create --fill

# after it is merged
git switch main
git pull
git branch -D feat/nama-fitur
```

If the branch was already pushed and then rebased again, replace the push command with `git push --force-with-lease`.

## Common Errors

**`! [rejected] main -> main (non-fast-forward)`**
There are new commits on the server. Run `git pull` first, then push.

**`Permission denied (publickey)`**
The SSH key isn't registered on GitHub. Repeat Step 1 and test with `ssh -T git@github.com`.

**Accidentally committed on `main`**
Move the commit to a new branch.

```bash
git branch feat/penyelamatan
git reset --keep origin/main
git switch feat/penyelamatan
```

**Want to undo a commit that was already pushed**
Use `git revert <hash>`. This command creates a new commit that reverses the change, without deleting history.

**Half-finished work but you have to switch branches**
Save it temporarily with `git stash -u`, then bring it back with `git stash pop`.

**Feel like your commit is gone**
Run `git reflog`. It records everywhere `HEAD` has been, and you can recover with `git branch selamat <hash>`.

## Summary

A healthy team workflow doesn't need to be complicated. `main` always runs, branches are short, commits are small with clear messages, review happens through pull requests, and branch protection acts as the fence. Start with a few rules that are actually followed, then add more as the team needs them.

Good luck trying it out, I hope it helps.

## References

- [Git documentation](https://git-scm.com/doc)
- [Pro Git Book](https://git-scm.com/book/en/v2)
- [GitHub Flow](https://docs.github.com/en/get-started/using-github/github-flow)
- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
- [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
