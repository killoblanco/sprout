import { Hono, type Context } from "hono";
import { beforeEach, expect, test } from "vitest";
import { Sprout } from "..";
import { Form } from "../forms";
import type { Row } from "../models";
import { DateTimeField, MoneyField } from "../models/fields";
import { fromLocalTime, toLocalTime } from "../models/fields/time-zone";
import { type FormMeta, FormView, View, type ViewMeta } from "../views";
import { Cliente, Factura } from "./models";
import { resetDatabase } from "./setup";

class NuevoCliente extends FormView {
  static meta = {
    title: "Nuevo cliente",
    lang: "es",
    model: Cliente,
    fields: ["nombre", "nit", "nota"],
  } satisfies FormMeta<typeof Cliente>;

  success(cliente: Row<Cliente>) {
    return `/clientes/${cliente.id}`;
  }
}

class EditarFactura extends FormView {
  static meta = {
    lang: "es",
    model: Factura,
    fields: ["numero", "total", "cuotas", "estado", "activa", "creada", "cliente"],
  } satisfies FormMeta<typeof Factura>;

  record(c: Context) {
    return Factura.get(Number(c.req.param("id")));
  }

  success() {
    return "/facturas";
  }
}

const urls = new Hono();
urls.all("/clientes/nuevo", NuevoCliente.handler);
urls.all("/facturas/:id", EditarFactura.handler);
const app = new Sprout().init({ urls, timeZone: "America/Bogota" });

const origin = "http://localhost";
const send = (path: string, values: Record<string, string>, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", body: new URLSearchParams(values), headers: { Origin: origin, ...headers } });

const json = { Accept: "application/json" };
const errorsOf = async (response: Response) => {
  const { fields } = (await response.json()) as { fields: { name: string; errors: string[] }[] };
  return Object.fromEntries(fields.filter((f) => f.errors.length > 0).map((f) => [f.name, f.errors]));
};

const nuevaFactura = async () => {
  const cliente = await Cliente.create({ nombre: "Ana", nit: "900123456-7" });
  const creada = new Date("2026-12-30T15:00:00Z");
  return Factura.create({ numero: "F-1", total: 150050, clienteId: cliente.id, creada });
};
const datos = { numero: "F-1", total: "1.500,50", cuotas: "1", estado: "pagada", creada: "2026-12-30T10:00", clienteId: "1" };

beforeEach(resetDatabase);

test("creates a record, redirects, and ignores what is not in the form", async () => {
  const response = await send("/clientes/nuevo", { nombre: " Ana ", nit: "900123456-7", nota: "", ultimaFacturaId: "7", id: "9" });

  expect(response.status).toBe(303);
  expect(response.headers.get("Location")).toBe("/clientes/1");
  expect(await Cliente.get(1)).toMatchObject({ nombre: "Ana", nota: null, ultimaFacturaId: null });
});

test("shows what was written with its errors, escaped", async () => {
  const response = await send("/clientes/nuevo", { nombre: '"><script>' + "x".repeat(20), nit: "" });
  const page = await response.text();

  expect(response.status).toBe(422);
  expect(page).toContain("Escribe como máximo 20 caracteres");
  expect(page).toContain("Este campo es obligatorio");
  expect(page).toContain('aria-describedby="cliente-nit-errors"');
  expect(page).not.toContain("<script>");
  expect(await Cliente.list()).toEqual([]);
});

test("keeps the messages of the fields and translates the ones of the database", async () => {
  expect(await errorsOf(await send("/clientes/nuevo", { nombre: "Ana", nit: "1" }, json))).toEqual({ nit: ["NIT inválido"] });

  await send("/clientes/nuevo", { nombre: "Ana", nit: "900123456-7" });
  const repeated = await send("/clientes/nuevo", { nombre: "Luis", nit: "900123456-7" }, json);
  expect(await errorsOf(repeated)).toEqual({ nit: ["Ya hay otro registro con este valor"] });
});

test("edits with the values of the record", async () => {
  await nuevaFactura();
  const page = await (await app.request("/facturas/1")).text();
  expect(page).toContain('value="1500,50"');
  expect(page).toContain('value="2026-12-30T10:00"');
  expect(page).toMatch(/<option value="borrador" selected/);
  expect(page).toMatch(/type="checkbox"[^>]*checked/);

  expect((await send("/facturas/1", { ...datos, total: "2.000" })).status).toBe(303);
  // An unchecked checkbox is not sent.
  expect(await Factura.get(1)).toMatchObject({ total: 200000, estado: "pagada", activa: false });
  expect((await Factura.get(1))!.creada).toEqual(new Date("2026-12-30T15:00:00Z"));

  expect((await app.request("/facturas/99")).status).toBe(404);
  expect((await app.request("/facturas/abc")).status).toBe(404);
});

test("rejects values that can't be read and relations that don't exist", async () => {
  await nuevaFactura();
  const wrong = { ...datos, total: "-1", cuotas: "uno", estado: "otra", creada: "2026-02-31T10:00", clienteId: "99" };
  const response = await send("/facturas/1", wrong, json);

  expect(response.status).toBe(422);
  expect(await errorsOf(response)).toEqual({
    total: ["Debe ser 0,00 o más"],
    cuotas: ["Este valor no es válido"],
    estado: ["Este valor no es válido"],
    creada: ["Este valor no es válido"],
    clienteId: ["Este valor no es válido"],
  });
  expect(await Factura.get(1)).toMatchObject({ total: 150050, estado: "borrador" });
});

test("a field that is not sent keeps its value", async () => {
  await nuevaFactura();
  await send("/facturas/1", { numero: "F-2" });
  expect(await Factura.get(1)).toMatchObject({ numero: "F-2", total: 150050, clienteId: 1 });
});

test("works for other frontends", async () => {
  const form = (await (await app.request("/clientes/nuevo", { headers: json })).json()) as { fields: unknown[] };
  expect((await app.request("/clientes/nuevo")).headers.get("Vary")).toBe("Accept");
  expect(form.fields[0]).toMatchObject({ name: "nombre", label: "Nombre", value: "", attributes: { maxlength: 20, required: true } });

  const created = await send("/clientes/nuevo", { nombre: "Ana", nit: "900123456-7" }, json);
  expect(created.status).toBe(201);
  expect(await created.json()).toEqual({ id: 1, location: "/clientes/1" });
});

test("rejects other sites, methods and content types", async () => {
  expect((await send("/clientes/nuevo", { nombre: "Ana" }, { Origin: "https://malo.example" })).status).toBe(403);
  expect((await app.request("/clientes/nuevo", { method: "PUT", headers: { Origin: origin } })).status).toBe(405);
  const body = JSON.stringify({ nombre: "Ana" });
  const headers = { Origin: origin, "Content-Type": "application/json" };
  expect((await app.request("/clientes/nuevo", { method: "POST", body, headers })).status).toBe(415);
  expect(() => new Sprout().init({ timeZone: "Bogota" })).toThrow(RangeError);
});

test("a form shared between requests doesn't keep their data", async () => {
  const shared = new Form(Cliente, { fields: ["nombre", "nit"] });
  const result = await shared.submit({ nombre: "Ana", nit: "1" }, { lang: "es", timeZone: "UTC" });
  expect("form" in result && result.form.field("nombre").value).toBe("Ana");
  expect(() => shared.fields).toThrow("not open");
});

test("reads money with the separators of each language", () => {
  const money = new MoneyField.base();
  const read = (text: string, lang: string) => money.parse(text, { lang, timeZone: "UTC" });

  expect([read("1.500,50", "es"), read("1500,5", "es"), read("1.500", "es"), read("-3", "es")]).toEqual([150050, 150050, 150000, -300]);
  expect([read("1,500.50", "en"), read("0.29", "en"), read("1500", "en")]).toEqual([150050, 29, 150000]);
  // Ambiguous or wrong: returned as text, and the schema rejects it.
  for (const [text, lang] of [["1.500", "en"], ["1500.50", "es"], ["1.50", "es"], ["1,234", "es"], ["$5", "es"], ["1e3", "en"]] as const) {
    expect(read(text, lang)).toBe(text);
  }
  expect(money.format(29, { lang: "es", timeZone: "UTC" })).toBe("0,29");
});

test("converts dates in time zones with daylight saving", () => {
  const cases = [
    ["2026-07-01T10:00", "America/New_York", "2026-07-01T14:00:00.000Z"],
    ["2026-12-01T10:00", "America/New_York", "2026-12-01T15:00:00.000Z"],
    ["2026-03-08T03:30", "America/New_York", "2026-03-08T07:30:00.000Z"],
    ["2026-03-29T00:30", "Europe/Madrid", "2026-03-28T23:30:00.000Z"],
    ["2026-12-30T23:59:58.120", "Asia/Kolkata", "2026-12-30T18:29:58.120Z"],
  ] as const;
  for (const [local, timeZone, utc] of cases) {
    expect(fromLocalTime(local, timeZone)?.toISOString()).toBe(utc);
    expect(toLocalTime(new Date(utc), timeZone)).toBe(local);
  }
  expect(new DateTimeField.base().parse("ayer", { lang: "es", timeZone: "UTC" })).toBe("ayer");
});

test("a view keeps the meta of the views it extends, and rejects unknown keys", async () => {
  class Base extends View {
    static meta: ViewMeta = { title: "Base", lang: "es" };
    render() {
      return <p>hola</p>;
    }
  }
  class Hija extends Base {
    static meta = { title: "Hija" };
  }
  const page = await (await new Hono().get("/", Hija.handler).request("/")).text();
  expect(page).toContain('lang="es"');
  expect(page).toContain("<title>Hija</title>");

  class MalEscrita extends Base {
    static meta = { title: "x", lnag: "es" };
  }
  expect(() => MalEscrita.handler).toThrow('"lnag" is not a valid key');
});

// Never runs: `tsc` checks that the marked lines fail to compile.
export const types = () => {
  // @ts-expect-error: not a field
  new Form(Factura, { fields: ["titulo"] });
  // @ts-expect-error: the id is automatic
  new Form(Factura, { fields: ["id"] });
  // @ts-expect-error: not a field
  ({ model: Factura, fields: ["titulo"] }) satisfies FormMeta<typeof Factura>;
};
