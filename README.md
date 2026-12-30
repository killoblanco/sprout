# Sprout 🌱

A TypeScript web framework for Cloudflare Workers, built on [Hono](https://hono.dev) and inspired by Django.

> **Early development.** Views, routing, models and forms work. Permissions and the admin are not implemented yet, and the package is not on npm.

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

## Models

A model produces its table, its validation and its migrations:

```ts
// models.ts
import { Model } from "@kevolution/sprout/models";
import { BelongsTo, MoneyField, TextField } from "@kevolution/sprout/models/fields";

export class Customer extends Model {
  static meta = { table: "customer" };

  name = new TextField({ max: 80 });
}

export class Invoice extends Model {
  static meta = { table: "invoice" };

  number = new TextField({ unique: true });
  total = new MoneyField({ min: 0 }); // in cents
  customer = new BelongsTo(() => Customer);
}
```

```ts
const customer = await Customer.create({ name: "Ana" });
await Invoice.create({ number: "A-1", total: 150000, customerId: customer.id });

const invoices = await Invoice.with("customer").list({ customerId: customer.id });
invoices[0].customer.name; // "Ana"
```

Models use the D1 database bound as `DB`. After changing them, write the migration with `sprout makemigrations` and apply it with `cf d1 migrations apply`.

## Forms

A form creates or edits a record of a model. It is validated on the server and saved, and then the person is redirected:

```tsx
import { type FormMeta, FormView } from "@kevolution/sprout/views";
import { Invoice } from "./models";

export class NewInvoicePage extends FormView {
  static meta = {
    title: "New invoice",
    model: Invoice,
    fields: ["number", "total", "customer"],
  } satisfies FormMeta<typeof Invoice>;

  success() {
    return "/invoices";
  }
}
```

```ts
urls.all("/invoices/new", NewInvoicePage.handler); // GET shows it, POST saves it
```

To edit, add `record(c)`, which returns the record, or null to answer 404.

Forms are headless. `FormView` draws basic HTML, and you can replace it in `render()` with the data of `this.form.fields` or `this.form.field("total")`: `label`, `attributes`, `choices` and `errors`. For a frontend in JavaScript, the same URL answers JSON to `Accept: application/json`.

Dates are read in the time zone of the app: `new Sprout().init({ urls, timeZone: "America/Bogota" })`. It is UTC by default.

## Try it

You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/killoblanco/sprout.git
cd sprout
pnpm install
cd sandbox
pnpm exec cf d1 migrations apply 12585dad-2963-4167-837b-fe54117fa6dd --local
pnpm dev
```

Then open the URL shown in the terminal.

## Structure

- [`pkgs/sprout`](pkgs/sprout): the framework.
- [`sandbox`](sandbox): a Worker app for trying it out.
