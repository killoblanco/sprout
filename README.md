# Sprout 🌱

A TypeScript web framework for Cloudflare Workers, built on [Hono](https://hono.dev) and inspired by Django.

> **Early development.** Views, routing, models, forms, lists, authentication, roles, UI components, the admin and plugins work. The package is not on npm.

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

await Invoice.list({}, { sort: "-total", limit: 10, search: { text: "ana", in: ["customer.name"] } });
await Invoice.where({ customerId: customer.id }).count();
await Invoice.list({ total: { gte: 100000, lt: 200000 } }); // also with dates
```

Searching ignores accents and capitals, and reads the whole table.

Models use the D1 database bound as `DB`. After changing them, write the migration with `sprout makemigrations` and apply it with `cf d1 migrations apply`.

A migration never deletes data unless you ask for it: if a model is gone, its table stays as it was, and if a field is gone, `makemigrations` stops and says so. `--drop` deletes both.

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

A `TextField({ multiline: true })` is a `<textarea>`: its field has `multiline`, and its text is in `value` instead of `attributes`.

To edit, add `record(c)`, which returns the record, or null to answer 404.

Forms are headless. `FormView` draws them with the [components](#components) of Sprout, and you can replace that in `render()` with the data of `this.form.fields` or `this.form.field("total")`: `label`, `attributes`, `choices` and `errors`. For a frontend in JavaScript, the same URL answers JSON to `Accept: application/json`.

Dates are read in the time zone of the app: `new Sprout().init({ urls, timeZone: "America/Bogota" })`. It is UTC by default.

## Lists

A list has search, order and pages, which go in the URL:

```tsx
import { type ListMeta, ListView } from "@kevolution/sprout/views";

export class InvoicesPage extends ListView {
  static meta = {
    title: "Invoices",
    model: Invoice,
    columns: ["number", "customer.name", "total", { header: "Late", cell: (invoice) => (invoice.isLate ? "Yes" : "No") }],
    search: ["number", "customer.name"],
    sort: "-total",
  } satisfies ListMeta<typeof Invoice>;

  link(invoice: { id: number }) {
    return `/invoices/${invoice.id}`; // where the first column goes
  }
}
```

Override `query(c)` to limit what each person sees: `Invoice.where({ sellerId: this.user!.id })`. With `Accept: application/json` it answers the same records.

`DeleteView` asks for confirmation and deletes the record of `:id`. If others depend on it, it says which ones and deletes nothing.

## Users and permissions

Export a model for your users from `src/models.ts`, which Sprout loads by itself, and turn on `auth`:

```ts
// models.ts
import { AuthUser } from "@kevolution/sprout/auth";

export class User extends AuthUser {
  static meta = { table: "user" };
}
```

```ts
// index.ts
export default new Sprout().init({ urls, auth: {} });
```

That adds `/login`, `/logout` and `/admin`, on top of [Better Auth](https://better-auth.com), whose options go in `auth`. Sign-up is closed: users are created in `/admin`, or by `sprout createsuperuser` for the first one. It needs a secret of at least 32 characters in `BETTER_AUTH_SECRET`.

Every model has the permissions `invoice.view`, `invoice.create`, `invoice.update` and `invoice.delete`, and can add its own:

```ts
static meta = { table: "invoice", permissions: { approve: "Approve invoices" } };
```

Superusers create roles with them in `/admin`, without a deploy. Forms, lists and `DeleteView` ask for the permission they need by themselves, and any other view says it in its meta:

```tsx
export class ReportPage extends View {
  static meta = { title: "Report", requires: "invoice.view" }; // or "login"

  render() {
    return this.can("invoice.create") ? <a href="/invoices/new">New invoice</a> : <p>Hello, {this.user?.name}</p>;
  }
}
```

A view without `requires` is public. Hashing passwords takes more CPU than the free plan of Workers allows, so deploying it needs the paid one.

## Admin

Export a `ModelAdmin` for each model from `src/admin.tsx`. Sprout finds them, and `/admin` has their lists, their forms and their deletion:

```tsx
// admin.tsx
import { type AdminMeta, ModelAdmin } from "@kevolution/sprout/admin";
import { Customer, Invoice } from "./models";

export class InvoiceAdmin extends ModelAdmin {
  static meta = {
    model: Invoice,
    title: "Invoices",
    columns: ["number", "customer", "total"],
    search: ["number", "customer.name"],
    sort: "-total",
    fields: ["number", "customer", "total"],
  } satisfies AdminMeta<typeof Invoice>;
}

export class CustomerAdmin extends ModelAdmin {
  static meta = { model: Customer } satisfies AdminMeta<typeof Customer>; // the rest is optional
}
```

- To enter, a role needs the permission `admin.access`, and then the ones of each model.
- `query(c)` limits the records that someone can see, edit and delete, and `save(values, record, c)` changes how they are saved. Both can use `this.user`.
- Users and roles are always there, only for superusers. To change them, extend `UserAdmin` or `RoleAdmin`.
- To change its name or its path, export `class MyAdmin extends Admin` with `static meta = { title: "My company", path: "/panel" }`.

Sprout loads `src/models.ts` and `src/admin.tsx`, or the `index` of a folder with that name. If yours are in another place, pass them to `init()` as `models` and `admin`.

## Plugins

A plugin adds pages, and the admin of its models, to an app. The first one is a blog, [`@kevolution/sprout-blog`](pkgs/blog):

```ts
// models.ts
import { BlogPost } from "@kevolution/sprout-blog/models";

export class Post extends BlogPost {
  static meta = { table: "post" };

  author = new BelongsTo(() => User);
  // and the fields that you want to add
}
```

```ts
// index.ts
import { blog } from "@kevolution/sprout-blog";

export default new Sprout().init({ urls, auth: {}, plugins: [blog({ path: "/blog" })] });
```

To add it to an app that is already deployed:

1. Run `sprout makemigrations blog`. It only adds tables, so the data that you have stays the same. If you also removed or renamed models, it asks which is which.
2. Commit the file that it writes.
3. When you deploy, apply the migrations before publishing the code: `cf d1 migrations apply <id> && cf deploy`. If one fails, nothing is published.

A plugin is a function that receives the models of the app and returns `{ title, urls, admin }`. Its models are grouped under its `title` in the menu of the admin. The app wins: its `urls` go first, and so does its `ModelAdmin` for the same model.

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

There are also `Alert`, `Badge`, `Card`, `Checkbox`, `DropdownMenu`, `Field`, `Input`, `Label`, `Layout`, `Heading`, `Logo`, `Pagination`, `Select`, `Table` and `Textarea`. `variant` and `size` change how they look, and `class` is to place them. `Dialog` needs a browser from 2025 or later; in older ones it doesn't open, and `DropdownMenu` opens in the middle of the page before late 2026.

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
- [`pkgs/blog`](pkgs/blog): the blog, a plugin.
- [`sandbox`](sandbox): a Worker app for trying them out.
