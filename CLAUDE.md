# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Sprout (`@kevolution/sprout`) is a TypeScript web framework on top of Hono 5, targeting Cloudflare Workers. It takes its style from Django without copying it literally: prefer an idiomatic TypeScript API over a transliterated Django name (`View.handler`, not `asView()`).

pnpm workspace:

- `pkgs/sprout`: the framework.
- `pkgs/blog`: `@kevolution/sprout-blog`, a blog as a plugin.
- `sandbox`: a Worker app that consumes it through `workspace:*`, used to try the framework out. App-specific code goes here, not in the package.

## Commands

Run from the repo root:

```sh
pnpm install
pnpm --filter sandbox typecheck   # regenerates the Worker types, then tsc over sandbox AND pkgs/*
pnpm --filter sandbox build
pnpm --filter sandbox run deploy  # migrates the real database and deploys to Cloudflare
```

After changing a class or the theme in `pkgs/sprout`, compile the stylesheet again; a test fails if you forget:

```sh
pnpm --filter @kevolution/sprout build:css   # writes ui/stylesheet.ts
```

Tests of the packages, with Vitest (there is no linter):

```sh
pnpm --filter "@kevolution/*" test
pnpm --filter @kevolution/sprout exec vitest run -t "loads relations"   # a single test
```

They run in Node: `tests/d1.mjs` replaces `cloudflare:workers` with SQLite in memory. The lines marked `@ts-expect-error` in `tests/` are the tests of the types, and only `typecheck` runs them.

From `sandbox/`:

```sh
pnpm exec hono request / --runtime vite      # without --runtime vite it can't resolve cloudflare:workers nor app.css; same for `hono batch`. `hono routes` doesn't work here
pnpm exec sprout makemigrations [name]       # --drop to delete data; writes migrations/NNNN_name.sql from src/models.ts
pnpm exec cf d1 migrations apply <id> --local   # <id> is the one of DB in cloudflare.config.ts
pnpm exec sprout createsuperuser <id> --local   # without --local it changes the real database
```

`pnpm --filter sandbox dev` is for humans; don't start it to check your work.

`sandbox/AGENTS.md` has the Cloudflare rules (`cf` CLI instead of wrangler, bindings in `cloudflare.config.ts`, secrets). Read it before touching bindings or config.

## Architecture

The TypeScript of the package has no build step (only `ui/stylesheet.ts` is generated): `exports` in `pkgs/sprout/package.json` points straight at the TypeScript source, and each public folder is a subpath (`@kevolution/sprout/views`, `/models`, ...). A new public folder needs an `index.ts` and an `exports` entry.

Request flow:

1. `sandbox/src/index.ts` calls `new Sprout().init({ urls, auth, ui, lang, timeZone })`, which mounts `urls` on a new Hono app, behind Hono's CSRF protection, and returns it as the Worker entrypoint. `settings.ts` carries the options to the views. `discover.ts` loads `src/models.ts` and `src/admin.tsx` of the app with the `import.meta.glob` of Vite, so nothing that those files import can import `core.ts`. The options `models` and `admin` replace them, and the tests need them.
2. `urls` is a plain Hono instance (`sandbox/src/urls.ts`) that maps paths to `SomeView.handler`.
3. `View.handler` (`pkgs/sprout/views/view.tsx`) is a static getter returning a Hono handler. It creates a new view per request, checks what it `requires` and calls `respond(c)`, which by default awaits `render(c)` and wraps the result in the base template from `ui/templates`.

Views extend `View` and return JSX from `render()`; the base class throws if it is missing. JSX is Hono's server-side JSX (`hono/jsx`), not React, so files containing it must be `.tsx`. `metaOf()` (`views/meta.ts`) merges the `static meta` of a view with the ones of the views it extends, and rejects unknown keys.

### Models

A model is a class whose properties are fields (see `sandbox/src/models.ts`). Everything is derived from it at runtime, without generated code:

- `new TextField()` is typed as its value (`string`), but creates a `Field`. `field()` in `models/fields/field.ts` does that; custom fields extend `TextField.base` and are wrapped with it.
- `fieldsOf(model)` (`models/table.ts`) is the only place that runs the class initializers, to collect the fields. Records are created by `hydrate()` (`models/record.ts`) without running them.
- `tableOf(model)` turns the fields into a Drizzle table, and `Model.schema` into a Zod schema. `create()` and `save()` always validate with it.
- What is fixed goes in `static meta`, in models and views. A model must declare its own `meta.table`, because the production build renames classes.
- A relation `cliente` is stored in `clienteId`, and `cliente` can only be read after `.with("cliente")`, both in types (`Row` in `models/types.ts`) and at runtime.

`models/database.ts` reads the D1 binding `DB`. It also reads the secret of the sessions, and it is the only file that imports `cloudflare:workers`, and it does so dynamically: `makemigrations` and the tests load the models in Node, where that module doesn't exist.

`sprout makemigrations` (`cli.mjs`) loads the models with the Vite of the app and compares them with `migrations/snapshot.json`; the logic is in `migrations/generate.ts`. Without `--drop` it never deletes data: the tables of the models that are gone stay in the snapshot, listed in `kept`. Nothing reachable from a Worker can import it, because it brings in `drizzle-kit`.

### Lists

- `Query` (`models/query.ts`) is immutable. Its filters add up, so what `where()` leaves out can't come back in `list()`, `get()` or `count()`.
- A filter compares with equality, or with a range such as `{ gte: 1 }`, which leaves out the records without a value.
- `resolvePath()` reads names such as `cliente.nombre`, through one relation at most. A whole relation can't be sorted or searched, because its text is written by `toString()`.
- `models/search.ts` searches with `instr()` and nested `replace()`, not `LIKE`: D1 rejects patterns of more than 50 bytes, and doesn't know accents. The tests use another SQLite, so try the changes on local D1.
- `ListView` only accepts from the URL the order of its own columns. It loads only the relations that it shows, because D1 allows 100 columns per result; a `{ header, cell }` loads all of them.
- `Field.format()` writes for a form, and `display()` for people.
- `DeleteView` looks for dependents in `settings.models`; `ProtectedError` covers the ones that it doesn't know.

### Forms

Forms are headless and always save a model; there are no forms without one. Validation only happens on the server.

- A `FormView` creates its form from `meta.model` and `meta.fields`. `new Form(Model, { fields })` (`forms/form.ts`) only has data: attributes, choices, values and errors of each field. It is immutable: `open()` and `submit()` return another form, so requests never share state. What is sent and is not in `fields` is ignored.
- Each `Field` knows its HTML `attributes()` and how to `parse()` and `format()` text, following the `lang` of the view and the `timeZone` of `init()`. `parse()` returns the text as is when it can't read it, and `schema()` rejects it.
- `FormView` (`views/form-view.tsx`) handles GET and POST, so it is registered with `urls.all()`. Its `render()` can be overridden, to put `renderForm()` in a layout or to use another HTML. With `Accept: application/json` it answers the same data as JSON.
- The messages are in `forms/messages.ts`, in English and Spanish. A message written in the `schema()` of a field wins over them.
- A relation is shown with the `toString()` of its records.

### Authentication and permissions

Better Auth says who someone is; the roles, which are Sprout's, what they can do. `auth: {}` in `init()` enables both, with `/api/auth/*`, `/login`, `/logout` and `/admin`. The app's `urls` are mounted before `/login`, `/logout` and `/admin`, so it can replace them.

- The app exports one model that extends `AuthUser`. `authModels(User)` (`auth/models.ts`) defines the other tables, and `makemigrations` adds them.
- The permissions come from the models in code: `invoice.view`, `create`, `update`, `delete`, plus `meta.permissions`. The roles that have them are in the database, edited in `/admin` only by superusers. Checking a permission that doesn't exist throws, instead of denying.
- `meta.requires` of a view is a permission, `"login"`, `"superuser"` or `"public"`. A plain view is public by default; a `FormView` asks for `create`, or `update` if it has `record()`, before loading anything.
- `auth/auth.ts` is the only file that uses Better Auth in the Worker, with a dynamic import. The user and roles are read on every request, so changes are immediate.
- Log in through `Auth.signIn()`, never `api.signInEmail()`: only requests to its handler have the limit of attempts.
- Better Auth stops checking the origin when `NODE_ENV` is `test`, so `disableOriginCheck: false` is explicit.
- Its plugins and social providers are left out of `AuthOptions` until their tables and their closed sign-up are solved.
- Users are deactivated, not deleted. `Form` options `extra`, `choices` and `save` exist for the admin, which edits things outside the model such as the password.

### Admin

- `Sprout.mountAdmin()` creates an `Admin` (`admin/admin.tsx`) with what `src/admin.tsx` exports. It finds the `ModelAdmin` classes and creates a `ListView`, two `FormView` and a `DeleteView` for each.
- `Admin.urls` is the only place that registers views, with `View.guarded("admin.access", ...)`. Never register one without it.
- `admin.access` is apart from the permissions of the models because an app can show some records to people who must not see all of them.
- `UserAdmin` and `RoleAdmin` (`admin/auth-admins.tsx`) are only for superusers, whatever the permissions. A plain `ModelAdmin` for users, roles or the tables of Better Auth fails at startup: it could give anyone the superuser flag, or show password hashes.
- There is a new `ModelAdmin` per request. Its `query()` limits the list, the totals, the form and the deletion.
- `extraColumns()` receives the whole page of records, so it needs one query instead of one per row.

### Plugins

- A plugin (`plugin.ts`) is a function that `init()` calls once with the models of the app, and returns `title`, `urls` and `admin`. `withPlugins()` (`admin/admin.tsx`) leaves out its `ModelAdmin` for the models that the app already manages. The menu groups by model with `title`, so those stay in the group of the plugin. Users and roles have their own, "Access".
- Its models have to be reachable from the `src/models.ts` of the app, because `makemigrations` only reads that file. That is why `Post extends BlogPost` is in the app, as `User extends AuthUser`, and `Category` is found through its relation.
- `models.ts` of a plugin can't import its `index.ts`: the models are loaded in Node.
- In the blog, everything public starts at `BlogPost.published()`. Never read posts for a public page in another way: drafts would leak in the feed, the search or the JSON. Only `PostPage` does it, after checking `post.update`.
- Markdown is rendered with HTML off, in `markdown.ts`. Don't turn it on without a sanitizer.
- The classes of `pkgs/blog` are compiled by the Tailwind of the app, with `theme.css`. In `admin.tsx`, use only the ones that `ui/stylesheet.ts` already has.

### UI

The components of `ui/components` look like shadcn/ui, but they are Hono's JSX on the server: no hooks with state, no event handlers and no JavaScript in the browser. `Dialog` and `DropdownMenu` use `<dialog>`, `commandfor` and `popover`. Recent browsers only, so no action of the admin can depend on them alone.

- `variant` and `size` change the look, with plain objects of classes. `class` is only to place a component: there is no `tailwind-merge`, so two classes for the same property clash. Write class names whole; Tailwind doesn't see the ones that are put together. The compiled stylesheet only has the classes that Sprout uses, so `mt-4` in an app without Tailwind may do nothing.
- There are two stylesheets. `ui/build.css` compiles into `ui/stylesheet.ts`, which `init()` serves at `/_sprout/ui.css` for the views with `meta.styles: "sprout"` (the admin and the login). The other views use `ui.css` of `init()`, if there is one.
- `ui/theme.css` has the variables, which are the "neutral" ones of shadcn/ui except `--ring` in light mode, and apps with Tailwind import it. Its `@source` lines are the folders whose classes those apps need. A new folder with classes goes there, or in `build.css` if only the admin uses it.
- `FormField.attributes` already has the `id`, `aria-invalid` and `aria-describedby`; `Field` only draws them.

`urls/url.ts` is an empty file.

## Design decisions

- The admin is configured apart from the models, with `ModelAdmin`, as in Django. Nothing about it goes in the meta of a model.
- Installed from npm, Sprout only works if Vite compiles its JSX with `hono/jsx` and doesn't pre-bundle it (`optimizeDeps.exclude`). It has to be solved before publishing; the sandbox doesn't show it, because it is linked.
- The names of the framework are in English.
- Never use `ON DELETE CASCADE`: recreating a parent table during a migration silently deletes its child rows. Cascading deletes will be done by the framework; for now, deleting a record with children fails.
- D1 ignores `PRAGMA foreign_keys=OFF`, which Drizzle generates. `adaptToD1()` replaces it and adds a check that rolls the migration back if a reference is broken.
- Money is an integer number of cents (`MoneyField`).
- `drizzle-orm` and `drizzle-kit` are release candidates pinned to the same exact version. Update them together.
