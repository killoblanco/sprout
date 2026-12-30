---
name: commit
description: Analyze the repo's changes and create several logical commits following Conventional Commits v1.0.0 with an emoji (gitmoji) at the start. Use it when the user asks to "make a commit", "commit", "commit the changes", "conventional commit", "haz un commit", "commitea los cambios", "puedes hacer los commits" or similar. Groups everything (including untracked files) by type/scope, writes each message in English, and executes the commits. Includes 4 custom types for AI tasks (🤖 agent, 🧠 model, 🗃️ data, 📊 eval). Invoking this skill counts as the explicit order to commit.
---

# Commit

Create commits that follow **Conventional Commits v1.0.0** with an **emoji (gitmoji) at the start**.
Analyze the repository state, group **all** changes into several logical commits, write each message
**in English**, and **execute** them.

> **Authorization.** The assistant never commits on its own initiative (see
> [.claude/rules/commit.md](../../rules/commit.md)). Invoking this skill — or a user trigger phrase
> like "commit the changes" / "puedes hacer los commits" — **is** the explicit order.
> A `PreToolUse` hook blocks any `git commit` that lacks the authorization signal this skill sets
> (step 4).

## Message format

Header line (always):

```
<emoji> <type>(<scope>): <description>
```

- `<emoji>`: **unicode** emoji (not the `:code:` shortcode), followed by a space.
- `<type>`: one of the types in the table below.
- `(<scope>)`: optional, lowercase (affected area).
- `<description>`: **in English**, imperative mood, lowercase initial, no trailing period.
  Recommended ≤ 72 characters (excluding the emoji); if you need more, move the detail to the body.

Canonical example: `✨ feat(auth): add Google sign-in`

The **entire message** (description, body, footers) is written **in English**.

### Body, footers, and breaking changes (as the change warrants)

- **Body** (optional): after a blank line, explain the *why* when it isn't obvious. Omit it for
  trivial changes.
- **Breaking changes**: mark with `!` after the type/scope (`feat(api)!: ...`) **and** add the footer
  `BREAKING CHANGE: <explanation>`. Prepend the 💥 emoji to the message.
- **Footers** (when applicable): `token: value` or `token #value` format, e.g. `Refs: #123`,
  `Reviewed-by: <name>`. Include `Co-authored-by:` **only** when there is real co-authorship — do
  **not** add automatic Claude co-authorship.

Practical way to create a commit with body/footer (multiple `-m` are joined with blank lines):

```bash
git commit -m "✨ feat(auth): add Google sign-in" \
           -m "Delegates auth to the provider so users skip password setup." \
           -m "Refs: #123"
```

## Types and their emoji

The **type determines the emoji** (1:1 mapping by default). The emoji matches the nature of the
change; don't mix them (e.g. don't use 🐛 with `feat`).

### Standard Conventional Commits types

| Type | Emoji | Code | When |
|------|-------|------|------|
| `feat` | ✨ | `:sparkles:` | New feature |
| `fix` | 🐛 | `:bug:` | Bug fix |
| `docs` | 📝 | `:memo:` | Documentation only |
| `style` | 🎨 | `:art:` | Code format/structure (use 💄 `:lipstick:` for UI style) |
| `refactor` | ♻️ | `:recycle:` | Code change without altering behavior |
| `perf` | ⚡️ | `:zap:` | Performance improvement |
| `test` | ✅ | `:white_check_mark:` | Add or fix tests |
| `build` | 👷 | `:construction_worker:` | Build system or dependencies (use ➕ `:heavy_plus_sign:` / ➖ `:heavy_minus_sign:` / 📦 `:package:` as appropriate) |
| `ci` | 💚 | `:green_heart:` | CI configuration or scripts |
| `chore` | 🔧 | `:wrench:` | Maintenance, config, misc tasks (use 🔨 `:hammer:` for dev scripts) |
| `revert` | ⏪️ | `:rewind:` | Revert a previous commit |

### Extended types for AI

Custom convention (gitmoji doesn't cover them). Each has **a single dedicated, non-colliding emoji**:

| Type | Emoji | When |
|------|-------|------|
| `agent` | 🤖 | Prompts, agents, subagents, **skills**, **rules**, LLM orchestration and logic |
| `model` | 🧠 | ML/AI models, training, fine-tuning, hyperparameters, weights |
| `data` | 🗃️ | Datasets, embeddings, RAG, vector indexes/stores, data pipelines |
| `eval` | 📊 | Evaluations, benchmarks, AI quality metrics, eval suites |

Examples:

```
🤖 agent(summarizer): add summarization prompt
🤖 agent(rules): forbid auto-commit without explicit order
🧠 model(classifier): tune LoRA hyperparameters
🗃️ data(rag): rebuild vector index
📊 eval(faithfulness): add hallucination benchmark
```

> The AI types extend the recommended Conventional Commits list (which only makes `feat`/`fix`
> mandatory). If the repo adopts a strict `commitlint`, it must include these 4 types.

### More specific emojis

The table above is the primary guide. For the **complete gitmoji catalog** (75 entries) see
[references/gitmoji.md](references/gitmoji.md) — use it when a more specific emoji fits better,
e.g. 🔒️ `:lock:` for a security `fix`, 🚑️ `:ambulance:` for a critical hotfix,
🎉 `:tada:` for the initial commit.

## Execution flow

### 1. Inspect the state

```bash
git status
git diff            # unstaged changes to tracked files
git diff --staged   # already-staged changes
```

- Also consider **untracked files** (new ones): they appear in `git status`. To see them all:
  `git status --porcelain`.
- **Always respect `.gitignore`** — never force-add ignored files (no `git add -f`).

**Stop and report (without committing) if:**
- There are no changes → report "clean working tree" and finish.
- The repo is in an abnormal state (merge/rebase/cherry-pick in progress, unresolved conflicts).
  Detected via `git status`. Don't commit blindly.

### 2. Group into several logical commits

Group **all** changes (including untracked) into **several commits**, split by **type and/or scope**
— e.g. one `docs` commit, one `feat`, one `chore` — so each commit is a coherent unit.

- By default, prefer **atomic commits per file**: if a single file mixes several types (e.g. `feat`
  + `refactor`), pick the **dominant type** instead of splitting by hunks, unless splitting by hunks
  is clearly clean and safe.
- If a change is **AI-domain** and would also fit a standard type (e.g. fixing a bug inside a
  prompt), **prefer the AI type by domain** (`agent`) over the standard one (`fix`), so the emoji
  communicates the domain.

### 3. Report the untracked files you will add

Before executing, **explicitly list** to the user the untracked (new) files that will enter the
history, grouped by commit. This makes what's added visible.

### 4. Set the authorization signal

Right before committing, create the ephemeral flag the `PreToolUse` hook requires:

```bash
printf '%s' "$(date +%s)" > "$(git rev-parse --git-dir)/claude-commit-auth"
```

It lives inside the `.git/` directory (git never lists or commits it) and **expires on its own** (the
hook ignores it after a few minutes), so authorization never stays "stuck" across sessions.

### 5. Create each commit

For **each group**, stage **only** its files (specific paths, **never** `git add -A`) and commit:

```bash
git add -- <path1> <path2> ...
git commit -m "<emoji> <type>(<scope>): <description>" [-m "<body>"] [-m "<footer>"]
```

- **Never** use `--no-verify`. If the repo has pre-commit hooks, let them run normally.
- If a **pre-commit hook fails** and blocks a commit: **stop**, show the hook's error to the user,
  **do not continue** with the remaining commits, and don't try to skip the hook. Go straight to
  step 6 to clean up the signal.
- Don't run lint/tests/type-check on your own (out of scope).

### 6. Remove the authorization signal (always)

No matter what happens — whether you finish the commits or abort on a failure — delete the flag:

```bash
rm -f "$(git rev-parse --git-dir)/claude-commit-auth"
```

### 7. Report

Show the created commits and the final state:

```bash
git log --oneline -n <number_of_commits_created>
git status
```

## Limits (do not do)

- **No** `git push`, PRs, or touching remote branches — local commits only.
- **No** history rewriting (`rebase`, `amend`, `--force`).
- **No** `--no-verify` under any circumstances.
- **No** committing files ignored by `.gitignore`.
- **No** automatic Claude co-authorship.
- **Never** commit without the user's explicit authorization.
