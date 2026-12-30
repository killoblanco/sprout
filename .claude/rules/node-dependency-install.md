---
title: Install new node dependencies classified and version-pinned
impact: MEDIUM
impactDescription: Keeps installs reproducible and the production dependency tree clean across npm/yarn/pnpm/bun
tags: node, dependencies, package-manager, npm, yarn, pnpm, bun
---

## Install new node dependencies classified and version-pinned

**Impact: MEDIUM (keeps installs reproducible and the production dependency tree clean across npm/yarn/pnpm/bun)**

When the assistant adds a **new** node dependency, it must (a) place the package
in the correct section (`dependencies` vs `devDependencies`) after validating
its intended use, and (b) pin it to an **exact version** — for every supported
package manager (npm, yarn, pnpm, bun). This rule is **behavioral guidance
only**: unlike the commit rule, there is **no enforcing `PreToolUse` hook**.

### Scope: new dependencies only

This rule fires **only** when adding a dependency that is **not already present**
in `package.json` under `dependencies`, `devDependencies`, `optionalDependencies`,
or `peerDependencies`. Upgrading, re-installing, or changing the version of an
already-listed package is **out of scope** — the rule does not fire.

It applies to **both** ways of adding a new dependency:

1. Running an install command via the package manager (`npm install`/`npm i`,
   `yarn add`, `pnpm add`, `bun add`) for a package not yet listed.
2. **Manually editing `package.json`** to add a new entry under `dependencies`
   or `devDependencies` without going through the package manager.

In both cases the classification and exact-version requirements below apply.

### Detect the package manager (then confirm)

Before installing, detect which package manager to use, in this **exact order**:

1. The `packageManager` field in `package.json` (e.g. `"pnpm@9.1.0"`) — take the
   manager name from it.
2. If absent, a lockfile present in the project root:
   - `yarn.lock` → yarn
   - `package-lock.json` → npm
   - `pnpm-lock.yaml` → pnpm
   - `bun.lockb` → bun
3. If none of the above is found, **ask the user** which manager to use.

Detection only **recommends**. The assistant **always confirms the chosen
manager with the user** before running any install command. If multiple
lockfiles are present, `packageManager` wins if present; otherwise surface the
ambiguity and ask the user.

### Classify: dependency vs devDependency

Before installing, decide whether the package belongs in `dependencies`
(runtime) or `devDependencies` (tooling/build/test) by validating its intended
use through this **source hierarchy**:

1. **Context7** — resolve the library id and read its official docs.
2. If Context7 is inconclusive or the library is not found → **web search**.
3. If both are inconclusive → apply the **type-based heuristic** below.

The assistant **proposes** the classification (with the reason/source) and
**confirms it with the user** before installing.

Heuristic fallback (default classification by package type when sources are
inconclusive):

- `devDependency`: type definitions (`@types/*`), linters, formatters, test
  runners/frameworks, build tools, bundlers, type checkers, dev CLIs.
- `dependency`: libraries imported by and required at runtime by the app.

### Pin to an exact version

Every new package is installed **pinned to an exact version** — no `^`, `~`,
`x`, `*`, or tag ranges may be left in `package.json`. Resolve the version as
follows:

- **No version specified** (e.g. `lodash`) → resolve to the **latest stable**
  release (ignore prereleases such as `next`/`beta`/`rc`) and pin to it.
- **A range specified** by the user (e.g. `^18`, `~4.2`, `>=5 <6`) → resolve to
  the **highest exact version that satisfies that range** and pin to it.
- **A tag specified** (e.g. `latest`, `next`) → resolve the tag to its concrete
  version and pin to that exact version.

Use each manager's exact-version flag (see table). Manual edits to
`package.json` must write a **bare exact version string** (e.g. `"4.17.21"`),
never a ranged one.

### Per-manager command reference

The assistant should confirm a manager's current flags via its docs if unsure.

| Manager | Add command | Exact-version flag | devDependency flag |
|---------|-------------|--------------------|--------------------|
| npm     | `npm install <pkg>@<ver>` | `--save-exact` (`-E`) | `--save-dev` (`-D`) |
| yarn    | `yarn add <pkg>@<ver>`    | `--exact` (`-E`)      | `--dev` (`-D`)      |
| pnpm    | `pnpm add <pkg>@<ver>`    | `--save-exact` (`-E`) | `--save-dev` (`-D`) |
| bun     | `bun add <pkg>@<ver>`     | `--exact` (`-E`)      | `--dev` (`-d`)      |

When adding several new packages at once, apply detection, classification, and
pinning to **each package individually**.

### Out of scope (does not fire)

- Global installs (`npm i -g`, `pnpm add -g`, `bun add -g`, `yarn global add`).
- Upgrades, dedupe, audit, or removal of existing dependencies.
- Re-pinning or rewriting versions of packages already in `package.json`.
- Lockfile strategy, registry config, or workspace/monorepo hoisting behavior.
- Mandating a specific manager — it is detected/asked per project.

**Incorrect (floating range, unconfirmed section, no manager check):**

```text
User: "Add lodash."
Assistant: npm install lodash        # ❌ writes "^4.17.21", never confirmed dep vs devDep,
                                     #    never detected/confirmed the manager
```

**Correct (detect + confirm manager, validate + confirm section, pin exact):**

```text
User: "Add lodash."
Assistant: "packageManager field says pnpm@9.1.0 — use pnpm? Context7 shows
            lodash is a runtime utility library, so I'll add it to
            `dependencies`, pinned exact. OK?"                     # ✅ confirms first
User: "Yes."
Assistant: pnpm add lodash@4.17.21 --save-exact                    # ✅ exact, right section
```

Reference: [node-dependency-install spec](../../specs/node-dependency-install.md)
