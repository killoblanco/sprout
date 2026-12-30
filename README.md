# Sprout 🌱

A TypeScript web framework for Cloudflare Workers, built on [Hono](https://hono.dev) and inspired by Django.

> **Early development.** Views and routing work. Models, forms and the admin are not implemented yet, and the package is not on npm.

## Example

A view is a class that returns JSX:

```tsx
// views/landing.tsx
import { View } from "@kevolution/sprout/views";

export class LandingPage extends View {
  render() {
    return <h1>Hello, Sprout!</h1>;
  }
}
```

Map it to a URL with a regular Hono app:

```ts
// urls.ts
import { Hono } from "hono";
import { LandingPage } from "./views/landing";

export const urls = new Hono();

urls.get("/", LandingPage.handler);
```

And start Sprout with those URLs:

```ts
// index.ts
import { Sprout } from "@kevolution/sprout";
import { urls } from "./urls";

export default new Sprout().init({ urls });
```

## Try it

You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/killoblanco/sprout.git
cd sprout
pnpm install
pnpm --filter sandbox dev
```

Then open the URL shown in the terminal.

## Structure

- [`pkgs/sprout`](pkgs/sprout): the framework.
- [`sandbox`](sandbox): a Worker app for trying it out.
