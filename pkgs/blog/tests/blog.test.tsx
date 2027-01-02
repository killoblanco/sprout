import { Sprout } from "@kevolution/sprout";
import { AuthUser } from "@kevolution/sprout/auth";
import { ModelAdmin } from "@kevolution/sprout/admin";
import { Model } from "@kevolution/sprout/models";
import { BelongsTo, TextField } from "@kevolution/sprout/models/fields";
import type { Hono } from "hono";
import { beforeEach, expect, test } from "vitest";
import { Role } from "../../sprout/auth/models";
import { superuserStatements } from "../../sprout/auth/superuser";
import { migrate, modelsIn, snapshotOf } from "../../sprout/migrations/generate";
import { browserOf, password } from "../../sprout/tests/browser";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "../../sprout/tests/d1.mjs";
import { blog } from "..";
import { BlogPostAdmin } from "../admin";
import { excerpt, render } from "../markdown";
import { BlogPost, Category, slugify } from "../models";

class User extends AuthUser {
  static meta = { table: "user" };
}

class Post extends BlogPost {
  static meta = { table: "post", label: "Entrada" };
  author = new BelongsTo(() => User);
  subtitle = new TextField({ null: true });
}

const models = { User, Post };
const start = (options = {}, admin = {}) =>
  new Sprout().init({ models, admin, auth: {}, lang: "es", timeZone: "America/Bogota", plugins: [blog({ description: "Notas", ...options })] });

let app: Hono;
let jefa: ReturnType<typeof browserOf>;
const read = async (path: string, who = browserOf(app)) => {
  const response = await who.get(path);
  return { status: response.status, html: await response.text(), headers: response.headers };
};

const day = (n: number) => new Date(Date.now() + n * 86_400_000);
const post = (title: string, publishedAt: Date | null, more: object = {}) =>
  Post.create({ title, slug: slugify(title), body: `Texto de ${title}`, publishedAt, authorId: 1, ...more });

beforeEach(async () => {
  const all = modelsIn(models);
  sqlite.exec(`PRAGMA foreign_keys=OFF; ${all.map(({ meta }) => `DROP TABLE IF EXISTS "${meta.table}";`).join(" ")} PRAGMA foreign_keys=ON`);
  for (const sql of (await migrate(await snapshotOf([]), await snapshotOf(all))).statements) sqlite.exec(sql);
  for (const { sql, params } of await superuserStatements(all, { name: "Jefa", email: "jefa@example.com", password })) {
    sqlite.prepare(sql).run(...params);
  }
  app = start();
  jefa = browserOf(app);
  await jefa.login("jefa@example.com");
});

test("drafts and scheduled posts are not in anything public", async () => {
  const category = await Category.create({ name: "Ideas", slug: "ideas" });
  const more = { categoryId: category.id };
  await post("Visible uno", day(-3), more);
  await post("Visible dos", day(-1), more);
  await post("Oculta borrador", null, more);
  await post("Oculta futura", day(1), more);

  for (const path of ["/blog", "/blog?q=texto", "/blog?sort=title", "/blog/category/ideas", "/blog/feed.xml", "/blog/sitemap.xml", "/blog/visible-uno", "/blog/visible-dos"]) {
    const { status, html } = await read(path);
    expect([path, status]).toEqual([path, 200]);
    expect(html, path).toMatch(/visible-(uno|dos)/);
    expect(html, path).not.toMatch(/oculta/i);
  }
  const json = await (await browserOf(app).get("/blog", { Accept: "application/json" })).json();
  expect(json).toMatchObject({ count: 2, rows: [{ title: "Visible dos", "author.name": "Jefa" }, { title: "Visible uno" }] });
  expect(JSON.stringify(json)).not.toContain("example.com");

  for (const slug of ["oculta-borrador", "oculta-futura", "no-existe"]) expect((await read(`/blog/${slug}`)).status).toBe(404);
  expect((await read("/blog?q=oculta")).html).toContain("Ninguna entrada coincide con «oculta»");
  expect((await read("/blog/category/no-existe")).status).toBe(404);
});

test("a preview is only for who can edit posts", async () => {
  await post("Borrador", null);
  const { html, headers } = await read("/blog/borrador", jefa);
  expect(html).toContain("Borrador. Solo ven esta página");
  expect(html).toContain('<meta name="robots" content="noindex"/>');
  expect(html).not.toContain("canonical");
  expect(headers.get("Cache-Control")).toContain("no-store");

  const enter = async (name: string, permissions: string[]) => {
    const role = await Role.create({ name, permissions });
    const email = `${name}@example.com`;
    await jefa.post("/admin/user/new", { name, email, password, active: "on", roles: String(role.id) });
    const person = browserOf(app);
    await person.login(email);
    return person;
  };
  expect((await read("/blog/borrador", await enter("lector", ["post.view"]))).status).toBe(404);
  expect((await read("/blog/borrador", await enter("editora", ["post.update"]))).status).toBe(200);
});

test("a scheduled post appears by itself", async () => {
  await post("Pronto", new Date(Date.now() + 150));
  expect((await read("/blog/pronto")).status).toBe(404);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect((await read("/blog/pronto")).status).toBe(200);
});

test("a post has its neighbours and its data for search engines", async () => {
  await post("Primera", day(-3));
  await post("Segunda", day(-2), { summary: 'Con "comillas" y </script>', cover: "/foto.jpg", coverAlt: "Un árbol" });
  await post("Tercera", day(-1));
  const { html } = await read("/blog/segunda");
  expect(html).toMatch(/href="\/blog\/primera" rel="prev"/);
  expect(html).toMatch(/href="\/blog\/tercera" rel="next"/);
  expect(html).toContain('<link rel="canonical" href="http://localhost/blog/segunda"/>');
  expect(html).toContain('<meta property="og:image" content="http://localhost/foto.jpg"/>');
  expect(html).toContain('alt="Un árbol"');
  const data = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]!;
  expect(JSON.parse(data)).toMatchObject({ "@type": "BlogPosting", headline: "Segunda", description: 'Con "comillas" y </script>', author: { name: "Jefa" } });

  app = start({ origin: "https://example.com" });
  expect((await read("/blog/segunda")).html).toContain('href="https://example.com/blog/segunda"');
});

test("the feed is valid XML, whatever people write", async () => {
  await post("A & B", day(-1), { summary: "<b>\u0001]]>" });
  const { html, headers } = await read("/blog/feed.xml");
  expect(headers.get("Content-Type")).toBe("application/rss+xml; charset=utf-8");
  expect(html).toContain("<title>A &amp; B</title>");
  expect(html).toContain("<description>&lt;b&gt;]]&gt;</description>");
  expect(html).toContain("<language>es</language>");
});

test("writes, publishes and edits in the admin", async () => {
  const values = { title: "¡Hola, Perú!", body: "Uno", summary: "", cover: "", coverAlt: "", categoryId: "", publishedAt: "", subtitle: "Más", slug: "" };
  const form = (await read("/admin/post/new", jefa)).html;
  expect(form).toContain("Crear entrada");
  expect(form).toContain("Publicar ahora");
  expect(form).toMatch(/<textarea[^>]*name="body"/);
  expect(form).toContain('name="subtitle"');
  expect(form).not.toMatch(/name="(authorId|updatedAt)"/);

  expect((await jefa.post("/admin/post/new", values)).status).toBe(303);
  expect((await jefa.post("/admin/post/new", { ...values, publishNow: "on", authorId: "99" })).status).toBe(303);
  expect(await Post.list()).toMatchObject([
    { slug: "hola-peru", publishedAt: null, authorId: 1, subtitle: "Más" },
    { slug: "hola-peru-2", publishedAt: expect.any(Date), authorId: 1 },
  ]);
  expect((await read("/blog/hola-peru-2")).status).toBe(200);

  // Changing the title keeps the address, so the links still work.
  const date = "2026-01-02T10:00";
  expect((await read("/admin/post/2", jefa)).html).not.toContain("Publicar ahora");
  await jefa.post("/admin/post/2", { ...values, title: "Otro", slug: "hola-peru-2", publishedAt: date });
  expect(await Post.get(2)).toMatchObject({ title: "Otro", slug: "hola-peru-2", publishedAt: new Date("2026-01-02T15:00Z") });
  await jefa.post("/admin/post/2", { ...values, slug: "Mi Dirección", publishedAt: date });
  expect(await Post.get(2)).toMatchObject({ slug: "mi-direccion" });
  const repeated = await jefa.post("/admin/post/2", { ...values, slug: "hola-peru" });
  expect(repeated.status).toBe(422);
  expect((await jefa.post("/admin/post/2", { ...values, slug: "mi-direccion", cover: "javascript:alert(1)" })).status).toBe(422);

  const list = (await read("/admin/post", jefa)).html;
  expect(list).toContain("Borrador");
  expect(list).toContain('href="/blog/mi-direccion"');

  await jefa.post("/admin/blog_category/new", { name: "Diseño", slug: "" });
  expect(await Category.list()).toMatchObject([{ name: "Diseño", slug: "diseno" }]);
});

test("the app can replace the admin of the posts, the layout and the path", async () => {
  class MiAdmin extends BlogPostAdmin {
    static override meta = { model: Post, title: "Artículos", fields: ["title", "body"] };
  }
  app = start({ path: "/notas", layout: (_: unknown, __: unknown, content: any) => <main id="mio">{content}</main> }, { MiAdmin });
  await post("Una", day(-1));
  expect((await read("/notas/una")).html).toContain('<main id="mio">');
  expect((await read("/blog")).status).toBe(404);
  jefa = browserOf(app);
  await jefa.login("jefa@example.com");
  expect((await read("/admin/post", jefa)).html).toContain("<title>Artículos · Sprout</title>");
  expect((await jefa.post("/admin/post/new", { title: "Dos", body: "x" })).status).toBe(303);
  expect(await Post.get(2)).toMatchObject({ slug: "dos", authorId: 1 });

  class Otro extends ModelAdmin {
    static override meta = { model: Post };
  }
  expect(() => start({}, { Otro })).not.toThrow();
});

test("a wrong configuration fails when the app starts", () => {
  expect(() => blog({ path: "/" })).toThrow('The path of the blog is "/"');
  expect(() => new Sprout().init({ models: { User }, plugins: [blog()] })).toThrow("needs a model that extends BlogPost");
  class Otra extends Post {
    static override meta = { table: "otra", label: "Otra" };
  }
  expect(() => new Sprout().init({ models: { Post, Otra }, plugins: [blog()] })).toThrow("Only one model");
  // Without an author it isn't a post.
  // @ts-expect-error
  class SinAutor extends BlogPost {}
  expect(SinAutor.prototype).toBeInstanceOf(Model);
});

test("works without users, only to read", async () => {
  await post("Una", day(-1));
  app = new Sprout().init({ models, plugins: [blog()] });
  expect((await read("/blog/una")).status).toBe(200);
  expect((await read("/blog/nada")).status).toBe(404);
});

test("Markdown can't put HTML or scripts in the page", () => {
  const html = render('# Uno\n\n<script>alert(1)</script>\n\n[a](javascript:alert(1)) ![f](/f.jpg)\n\n```\n<pre>\n```');
  expect(html).toContain("<h2>Uno</h2>");
  expect(html).not.toContain("<script");
  expect(html).not.toContain('href="javascript');
  expect(html).toContain('<img src="/f.jpg" alt="f" loading="lazy">');
  expect(html).toContain('<pre tabindex="0"><code>&lt;pre&gt;');
  expect(excerpt("# Uno\n\nDos **tres**\ncuatro [cinco](/x) `seis`")).toBe("Uno Dos tres cuatro cinco seis");
  expect(excerpt("palabra ".repeat(50), 20)).toBe("palabra palabra…");
});

test("addresses", () => {
  expect(slugify("¡Hola, Perú! 2026")).toBe("hola-peru-2026");
  expect(slugify("日本語 テスト")).toBe("日本語-テスト");
  expect(slugify("¿?")).toBe("");
  expect(slugify("a".repeat(79) + " b")).toBe("a".repeat(79));
});
