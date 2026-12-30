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
pnpm --filter sandbox run deploy  # deploys to Cloudflare
```

Tests of the package, with Vitest (there is no linter):

```sh
pnpm --filter @kevolution/sprout test
pnpm --filter @kevolution/sprout exec vitest run -t "loads relations"   # a single test
```

They run in Node: `tests/d1.mjs` replaces `cloudflare:workers` with SQLite in memory. The lines marked `@ts-expect-error` in `tests/` are the tests of the types, and only `typecheck` runs them.

From `sandbox/`:

```sh
pnpm exec hono routes
pnpm exec hono request / --runtime vite      # without --runtime vite it can't resolve cloudflare:workers; same for `hono batch`
pnpm exec sprout makemigrations [name]       # writes migrations/NNNN_name.sql from src/models.ts
pnpm exec cf d1 migrations apply <id> --local   # <id> is the one of DB in cloudflare.config.ts
```

`pnpm --filter sandbox dev` is for humans; don't start it to check your work.

`sandbox/AGENTS.md` has the Cloudflare rules (`cf` CLI instead of wrangler, bindings in `cloudflare.config.ts`, secrets). Read it before touching bindings or config.

## Architecture

The package has no build step: `exports` in `pkgs/sprout/package.json` points straight at the TypeScript source, and each public folder is a subpath (`@kevolution/sprout/views`, `/models`, ...). A new public folder needs an `index.ts` and an `exports` entry.

Request flow:

1. `sandbox/src/index.ts` calls `new Sprout().init({ urls, timeZone })`, which mounts `urls` on a new Hono app, behind Hono's CSRF protection, and returns it as the Worker entrypoint.
2. `urls` is a plain Hono instance (`sandbox/src/urls.ts`) that maps paths to `SomeView.handler`.
3. `View.handler` (`pkgs/sprout/views/view.tsx`) is a static getter returning a Hono handler. It creates a new view per request and calls `respond(c)`, which by default awaits `render(c)` and wraps the result in the base template from `ui/templates`.

Views extend `View` and return JSX from `render()`; the base class throws if it is missing. JSX is Hono's server-side JSX (`hono/jsx`), not React, so files containing it must be `.tsx`. `metaOf()` (`views/meta.ts`) merges the `static meta` of a view with the ones of the views it extends, and rejects unknown keys.

### Models

A model is a class whose properties are fields (see `sandbox/src/models.ts`). Everything is derived from it at runtime, without generated code:

- `new TextField()` is typed as its value (`string`), but creates a `Field`. `field()` in `models/fields/field.ts` does that; custom fields extend `TextField.base` and are wrapped with it.
- `fieldsOf(model)` (`models/table.ts`) is the only place that runs the class initializers, to collect the fields. Records are created by `hydrate()` (`models/record.ts`) without running them.
- `tableOf(model)` turns the fields into a Drizzle table, and `Model.schema` into a Zod schema. `create()` and `save()` always validate with it.
- What is fixed goes in `static meta`, in models and views. A model must declare its own `meta.table`, because the production build renames classes.
- A relation `cliente` is stored in `clienteId`, and `cliente` can only be read after `.with("cliente")`, both in types (`Row` in `models/types.ts`) and at runtime.

`models/database.ts` reads the D1 binding `DB`. It is the only file that imports `cloudflare:workers`, and it does so dynamically: `makemigrations` and the tests load the models in Node, where that module doesn't exist.

`sprout makemigrations` (`cli.mjs`) loads the models with the Vite of the app and compares them with `migrations/snapshot.json`; the logic is in `migrations/generate.ts`. Nothing reachable from a Worker can import it, because it brings in `drizzle-kit`.

### Forms

Forms are headless and always save a model; there are no forms without one. Validation only happens on the server.

- A `FormView` creates its form from `meta.model` and `meta.fields`. `new Form(Model, { fields })` (`forms/form.ts`) only has data: attributes, choices, values and errors of each field. It is immutable: `open()` and `submit()` return another form, so requests never share state. What is sent and is not in `fields` is ignored.
- Each `Field` knows its HTML `attributes()` and how to `parse()` and `format()` text, following the `lang` of the view and the `timeZone` of `init()`. `parse()` returns the text as is when it can't read it, and `schema()` rejects it.
- `FormView` (`views/form-view.tsx`) handles GET and POST, so it is registered with `urls.all()`. Its `render()` is basic HTML meant to be overridden. With `Accept: application/json` it answers the same data as JSON.
- The messages are in `forms/messages.ts`, in English and Spanish. A message written in the `schema()` of a field wins over them.
- A relation is shown with the `toString()` of its records.

`ListView` is still an empty class, and `urls/url.ts` is an empty file.

## Design decisions

- One model definition should also produce the permissions and the admin. Not implemented yet.
- The names of the framework are in English.
- Never use `ON DELETE CASCADE`: recreating a parent table during a migration silently deletes its child rows. Cascading deletes will be done by the framework; for now, deleting a record with children fails.
- D1 ignores `PRAGMA foreign_keys=OFF`, which Drizzle generates. `adaptToD1()` replaces it and adds a check that rolls the migration back if a reference is broken.
- Money is an integer number of cents (`MoneyField`).
- `drizzle-orm` and `drizzle-kit` are release candidates pinned to the same exact version. Update them together.
