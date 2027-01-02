```txt
pnpm install
pnpm dev
```

```txt
pnpm run deploy
```

It applies the pending migrations to the real database, and publishes the code only if they work.

After changing `src/models.ts`, write the migration and apply it to the local database. The ID is the one of `DB` in `cloudflare.config.ts`:

```txt
pnpm exec sprout makemigrations
pnpm exec cf d1 migrations apply <id> --local
```

To log in, write a secret in `.dev.vars` (see `.dev.vars.example`) and create the first user:

```txt
pnpm exec sprout createsuperuser <id> --local
```

It is a blog, made with the plugin of `pkgs/blog`: `src/index.ts` turns it on, and `src/models.ts` has its posts. They are written in `/admin`.

To change what `/admin` shows of a model, export a `ModelAdmin` from `src/admin.tsx`. Sprout loads that file and `src/models.ts` by itself.

The styles are in `src/app.css`, which Tailwind compiles.

Bindings are declared in `cloudflare.config.ts`. To generate the `Env` type from it, run:

```txt
pnpm typecheck
```

Then pass `Env` as the generic when instantiating `Hono`:

```ts
// src/index.ts
const app = new Hono<{ Bindings: Env }>()
```
