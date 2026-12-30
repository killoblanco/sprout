# Sprout 🌱

A TypeScript web framework for Cloudflare Workers, built on [Hono](https://hono.dev) and inspired by Django.

> **Early development.** Views, routing, models, forms, authentication, roles and UI components work. The admin only manages users and roles for now, and the package is not on npm.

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

Forms are headless. `FormView` draws them with the [components](#components) of Sprout, and you can replace that in `render()` with the data of `this.form.fields` or `this.form.field("total")`: `label`, `attributes`, `choices` and `errors`. For a frontend in JavaScript, the same URL answers JSON to `Accept: application/json`.

Dates are read in the time zone of the app: `new Sprout().init({ urls, timeZone: "America/Bogota" })`. It is UTC by default.

## Users and permissions

Export a model for your users, and pass your models to `init()`:

```ts
// models.ts
import { AuthUser } from "@kevolution/sprout/auth";

export class User extends AuthUser {
  static meta = { table: "user" };
}
```

```ts
// index.ts
import * as models from "./models";

export default new Sprout().init({ urls, models, auth: {} });
```

That adds `/login`, `/logout` and `/admin`, on top of [Better Auth](https://better-auth.com), whose options go in `auth`. Sign-up is closed: users are created in `/admin`, or by `sprout createsuperuser` for the first one. It needs a secret of at least 32 characters in `BETTER_AUTH_SECRET`.

Every model has the permissions `invoice.view`, `invoice.create`, `invoice.update` and `invoice.delete`, and can add its own:

```ts
static meta = { table: "invoice", permissions: { approve: "Approve invoices" } };
```

Superusers create roles with them in `/admin`, without a deploy. A form asks for the permission it needs by itself, and any other view says it in its meta:

```tsx
export class InvoicesPage extends View {
  static meta = { title: "Invoices", requires: "invoice.view" }; // or "login"

  render() {
    return this.can("invoice.create") ? <a href="/invoices/new">New invoice</a> : <p>Hello, {this.user?.name}</p>;
  }
}
```

A view without `requires` is public. Hashing passwords takes more CPU than the free plan of Workers allows, so deploying it needs the paid one.

## Components

`@kevolution/sprout/ui` has components with the look of [shadcn/ui](https://ui.shadcn.com). They are written as in React, but run on the server and send no JavaScript:

```tsx
import { Button, DataTable, Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@kevolution/sprout/ui";

<DataTable
  rows={invoices}
  empty="There are no invoices yet."
  columns={[
    { header: "Number", cell: (invoice) => <a href={`/invoices/${invoice.id}`}>{invoice.number}</a> },
    { header: "Total", numeric: true, cell: (invoice) => money.format(invoice.total / 100) },
  ]}
/>

<Dialog>
  <DialogTrigger variant="destructive">Delete</DialogTrigger>
  <DialogContent>
    <DialogTitle>Delete the invoice?</DialogTitle>
    <DialogClose>Cancel</DialogClose>
  </DialogContent>
</Dialog>
```

There are also `Alert`, `Badge`, `Card`, `Checkbox`, `DropdownMenu`, `Field`, `Input`, `Label`, `Layout`, `Logo`, `Select`, `Table` and `Textarea`. `variant` and `size` change how they look, and `class` is to place them. `Dialog` needs a browser from 2025 or later; in older ones it doesn't open, and `DropdownMenu` opens in the middle of the page before late 2026.

Using them is optional. They need a stylesheet, which `init()` adds to your views:

```ts
import { stylesheet } from "@kevolution/sprout/ui";

new Sprout().init({ urls, ui: { css: stylesheet } }); // already compiled: you don't need Tailwind
```

That stylesheet only has the classes that Sprout uses, so place the components with your own CSS.

If your app uses Tailwind, import the theme in your own CSS and pass its URL instead:

```css
/* app.css */
@import "tailwindcss" source(".");
@import "@kevolution/sprout/ui/theme.css";
```

```ts
import css from "./app.css?url";

new Sprout().init({ urls, ui: { css } });
```

`/admin` and `/login` always use the stylesheet of Sprout. To change their colors, pass another one in `ui.theme`, with the variables of shadcn/ui. By default they are its neutral ones:

```css
:root {
  --primary: oklch(0.47 0.12 150);
  --radius: 0.25rem;
}

@media (prefers-color-scheme: dark) {
  :root {
    --primary: oklch(0.8 0.15 150);
  }
}
```

Dark mode follows the system, so the `.dark` block of a shadcn/ui theme goes in that media query.

## Try it

You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/killoblanco/sprout.git
cd sprout
pnpm install
cd sandbox
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > .dev.vars
pnpm exec cf d1 migrations apply 12585dad-2963-4167-837b-fe54117fa6dd --local
pnpm exec sprout createsuperuser 12585dad-2963-4167-837b-fe54117fa6dd --local
pnpm dev
```

Then open the URL shown in the terminal.

## Structure

- [`pkgs/sprout`](pkgs/sprout): the framework.
- [`sandbox`](sandbox): a Worker app for trying it out.
