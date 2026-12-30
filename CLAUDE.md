# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Sprout (`@kevolution/sprout`) is a TypeScript web framework on top of Hono 5, targeting Cloudflare Workers. It takes its style from Django without copying it literally: prefer an idiomatic TypeScript API over a transliterated Django name (`View.handler`, not `asView()`).

pnpm workspace:

- `pkgs/sprout`: the framework.
- `sandbox`: a Worker app that consumes it through `workspace:*`, used to try the framework out. App-specific code goes here, not in the package.

## Commands

Run from the repo root:

```sh
pnpm install
pnpm --filter sandbox typecheck   # regenerates the Worker types, then tsc over sandbox AND pkgs/sprout
pnpm --filter sandbox build
pnpm --filter sandbox deploy      # deploys to Cloudflare
```

There is no test runner or linter. Check behaviour with the Hono CLI, from `sandbox/`:

```sh
pnpm exec hono routes
pnpm exec hono request / --runtime vite   # --runtime vite provides the Cloudflare bindings
```

`pnpm --filter sandbox dev` is for humans; don't start it to check your work.

`sandbox/AGENTS.md` has the Cloudflare rules (`cf` CLI instead of wrangler, bindings in `cloudflare.config.ts`, secrets). Read it before touching bindings or config.

## Architecture

The package has no build step: `exports` in `pkgs/sprout/package.json` points straight at the TypeScript source, and each public folder is a subpath (`@kevolution/sprout/views`, `/models`, ...). A new public folder needs an `index.ts` and an `exports` entry.

Request flow:

1. `sandbox/src/index.ts` calls `new Sprout().init({ urls })`, which mounts `urls` on a new Hono app and returns it as the Worker entrypoint.
2. `urls` is a plain Hono instance (`sandbox/src/urls.ts`) that maps paths to `SomeView.handler`.
3. `View.handler` (`pkgs/sprout/views/view.tsx`) is a static getter returning a Hono handler. It creates a new view per request, awaits `render(c)` and wraps the result in the base template from `ui/templates`.

Views extend `View` and return JSX from `render()`; the base class throws if it is missing. JSX is Hono's server-side JSX (`hono/jsx`), not React, so files containing it must be `.tsx`.

`Model`, `Field`, `Form`, `FormView` and `ListView` are still empty classes, and `urls/url.ts` is an empty file.

## Design decisions for the model layer (not implemented yet)

- One model definition should produce the migration, validation, permissions and admin.
- Models are classes with field instances, plus `static permisos` and `static admin`: `nombre = new TextField({ max: 80 })`.
- Custom fields: `const NitField = field(class NitField extends TextField.base { ... })`.
- The database is Cloudflare D1. Never use `ON DELETE CASCADE`: recreating a parent table during a migration silently deletes its child rows. The framework does cascading deletes itself, and migrations must run `foreign_key_check`.
