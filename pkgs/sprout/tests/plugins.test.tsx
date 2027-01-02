import { Hono, type Context } from "hono";
import { beforeEach, expect, test } from "vitest";
import { Sprout, type Plugin } from "..";
import { ModelAdmin } from "../admin";
import { Form } from "../forms";
import { type Filter, Model } from "../models";
import { TextField } from "../models/fields";
import { Field } from "../ui";
import { View } from "../views";
import { browserOf, createSuperuser } from "./browser";
import * as models from "./models";
import { resetDatabase } from "./setup";

const { Cliente, Factura } = models;

class Saludo extends View {
  static override meta = { title: "Saludo" };

  render() {
    return <p>Hola</p>;
  }

  override head(c: Context) {
    return <meta name="description" content={`"${this.title}" en ${c.req.path}`} />;
  }
}

class DelPlugin extends ModelAdmin {
  static override meta = { model: Cliente, title: (lang: string) => (lang === "es" ? "Del plugin" : "From the plugin") };
}

const plugin: Plugin = ({ models }) => {
  expect(models).toContain(Cliente);
  return { title: (lang) => (lang === "es" ? "Complemento" : "Add-on"), urls: new Hono().get("/hola", Saludo.handler).get("/otra", Saludo.handler), admin: { DelPlugin } };
};

beforeEach(resetDatabase);

test("a plugin adds urls and admins, and the app can replace them", async () => {
  await createSuperuser();
  const menu = async (admin: Record<string, unknown>) => {
    const urls = new Hono().get("/otra", (c) => c.text("de la app"));
    const app = new Sprout().init({ urls, models, admin, auth: {}, lang: "es", plugins: [plugin] });
    const jefa = browserOf(app);
    await jefa.login("jefa@example.com");
    expect(await (await jefa.get("/hola")).text()).toContain("<p>Hola</p>");
    expect(await (await jefa.get("/otra")).text()).toBe("de la app");
    // Closed where the page is not of the plugin. The users and roles have their own group.
    const users = await (await jefa.get("/admin/user")).text();
    expect(users).toMatch(/<details class="group"><summary[^]*?Complemento[^]*?<details open="" class="group"><summary[^]*?Acceso[^]*?href="\/admin\/user" aria-current="page"[^]*?href="\/admin\/role"/);
    const html = await (await jefa.get("/admin/cliente")).text();
    // Also when the app manages the model itself.
    expect(html).toMatch(/<details open="" class="group"><summary[^]*?Complemento[^]*?href="\/admin\/cliente" aria-current="page"[^]*?<\/details>/);
    return html;
  };
  expect(await menu({})).toContain("<title>Del plugin · Sprout</title>");

  class DeLaApp extends ModelAdmin {
    static override meta = { model: Cliente, title: "De la app" };
  }
  expect(await menu({ DeLaApp })).toContain("<title>De la app · Sprout</title>");
});

test("head() adds to the head, escaped", async () => {
  const html = await (await new Sprout().init({ urls: new Hono().get("/", Saludo.handler) }).request("/")).text();
  expect(html).toMatch(/<meta name="description" content="&quot;Saludo&quot; en \/"\/><\/head>/);
});

test("filters by ranges, which leave out what has no value", async () => {
  const { id: clienteId } = await Cliente.create({ nombre: "Ana", nit: "900123456-1", nota: "b" });
  await Cliente.create({ nombre: "Eva", nit: "900123456-2" });
  for (const [numero, day] of [["F-1", 1], ["F-2", 2], ["F-3", 3]] as const) {
    await Factura.create({ numero, total: day, clienteId, creada: new Date(2026, 0, day) });
  }
  const numbers = async (filter: Filter<models.Factura>) => (await Factura.list(filter)).map(({ numero }) => numero);
  expect(await numbers({ creada: { lte: new Date(2026, 0, 2) } })).toEqual(["F-1", "F-2"]);
  expect(await numbers({ creada: { gt: new Date(2026, 0, 1), lt: new Date(2026, 0, 3) } })).toEqual(["F-2"]);
  expect(await Factura.where({ total: { gte: 2 } }).count({ numero: "F-3" })).toBe(1);
  expect(await Cliente.count({ nota: { lte: "z" } })).toBe(1);

  // @ts-expect-error: not a comparison
  await expect(Factura.list({ total: { like: 1 } })).rejects.toThrow('has no "like"');
  await expect(Factura.list({ total: {} })).rejects.toThrow("is empty");
  await expect(Factura.list({ total: { gte: undefined } })).rejects.toThrow("has no value");
  // @ts-expect-error: a boolean has no order
  await Factura.list({ activa: { gt: false } });
});

test("a long text is a textarea with its line breaks", async () => {
  class Nota extends Model {
    static meta = { table: "nota", label: (lang: string) => (lang === "es" ? "Nota" : "Note") };
    texto = new TextField({ multiline: true, max: 5000, help: (lang) => (lang === "es" ? "Ayuda" : "Help") });
  }
  let saved: Record<string, unknown> = {};
  const form = new Form(Nota, {
    fields: ["texto"],
    save: async (values) => {
      saved = values;
      return values as any;
    },
  });
  const locale = { lang: "es", timeZone: "UTC" };
  await form.submit({ texto: "uno\r\ndos" }, locale);
  expect(saved).toEqual({ texto: "uno\ndos" });

  const wrong = await form.submit({ texto: `</textarea>${"x".repeat(5000)}` }, locale);
  const field = "form" in wrong ? wrong.form.field("texto") : null!;
  expect(field).toMatchObject({ multiline: true, help: "Ayuda" });
  expect(field.attributes).not.toHaveProperty("value");
  const html = String(<Field field={field} />);
  expect(html).toMatch(/<textarea[^>]* name="texto"[^>]* rows="16"[^>]*>&lt;\/textarea&gt;x/);
  expect(html).not.toContain("<input");
});
