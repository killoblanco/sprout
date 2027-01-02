import { Hono } from "hono";
import { beforeEach, expect, test } from "vitest";
import { Sprout } from "..";
import { DeleteView, type DeleteMeta, ListView, type ListMeta } from "../views";
import * as models from "./models";
import { resetDatabase } from "./setup";

const { Cliente, Factura } = models;

class Facturas extends ListView {
  static meta = {
    title: "Facturas",
    model: Factura,
    columns: ["numero", "cliente.nombre", "total", "activa", { header: "NIT", sort: "cliente.nit", cell: (factura) => factura.cliente.nit }],
    search: ["numero", "cliente.nombre"],
    sort: "-total",
  } satisfies ListMeta<typeof Factura>;

  link(factura: { id: number }) {
    return `/facturas/${factura.id}`;
  }
}

class Clientes extends ListView {
  static meta = { model: Cliente, columns: ["nombre", "ultimaFactura"] } satisfies ListMeta<typeof Cliente>;
}

class Pagadas extends Facturas {
  query() {
    return Factura.where({ estado: "pagada" });
  }
}

class BorrarCliente extends DeleteView {
  static meta = { model: Cliente } satisfies DeleteMeta<typeof Cliente>;
  success() {
    return "/clientes";
  }
}

const urls = new Hono()
  .get("/facturas", Facturas.handler)
  .get("/pagadas", Pagadas.handler)
  .get("/clientes", Clientes.handler)
  .all("/clientes/:id/borrar", BorrarCliente.handler);
const app = new Sprout().init({ urls, models, lang: "es" });
const json = { headers: { Accept: "application/json" } };
const lista = async (path: string): Promise<any> => (await app.request(path, json)).json();
const html = async (path: string) => (await app.request(path)).text();

let ana: Awaited<ReturnType<typeof Cliente.create>>;
beforeEach(async () => {
  await resetDatabase();
  ana = await Cliente.create({ nombre: "Ana <b>", nit: "900123456-1" });
  const jose = await Cliente.create({ nombre: "José", nit: "900123456-2" });
  for (let n = 1; n <= 30; n++) {
    await Factura.create({ numero: `F${n}`, total: n * 100_000, clienteId: n % 10 === 0 ? jose.id : ana.id, estado: n === 7 ? "pagada" : "borrador" });
  }
});

test("shows the columns written as people read them", async () => {
  const page = await html("/facturas");
  expect(page).toContain("<title>Facturas</title>");
  expect(page).toMatch(/<a href="\/facturas\/30"[^>]*>F30<\/a>/);
  expect(page).toContain("30.000,00");
  expect(page).toContain("Ana &lt;b&gt;");
  expect(page).toContain("900123456-1");
  expect(page).toContain("Sí");
  expect(page).toContain("Cliente · Nombre");
  expect(page).toContain("30 registros");
  expect(page).toContain("Página 1 de 2");
  expect(page).toMatch(/<th scope="col" aria-sort="descending"><div[^>]*><a href="\/facturas\?sort=total"/);
});

test("the URL has the page, the order and the search", async () => {
  expect((await lista("/facturas")).rows[0]).toEqual({ id: 30, numero: "F30", "cliente.nombre": "José", total: 3_000_000, activa: true });
  expect((await lista("/facturas?page=2")).rows.map((row: any) => row.id)).toEqual([5, 4, 3, 2, 1]);
  expect((await lista("/facturas?sort=total")).rows[0].id).toBe(1);
  expect((await lista("/facturas?sort=-cliente.nit")).rows[0]["cliente.nombre"]).toBe("José");
  expect(await lista("/facturas?q=jose")).toMatchObject({ count: 3, pages: 1, rows: [{ id: 30 }, { id: 20 }, { id: 10 }] });

  const page = await html("/facturas?q=ana&sort=numero&estado=x");
  expect(page).toContain('href="/facturas?q=ana&amp;sort=numero&amp;estado=x&amp;page=2"');
  expect(page).toContain('href="/facturas?q=ana&amp;sort=-numero&amp;estado=x"');
  expect(page).toContain('<input type="hidden" name="estado" value="x"/>');
  expect(await html("/facturas?q=%3Cscript%3E")).toContain("Nada coincide con «&lt;script&gt;».");
});

test("what is wrong in the URL is ignored", async () => {
  for (const query of ["page=0", "page=-3", "page=abc", "page=1.5", "page=1e99", "sort=creada", "sort=nada", "sort=cliente", "sort=--total", "sort=__proto__"]) {
    expect(await lista(`/facturas?${query}`), query).toMatchObject({ page: 1, rows: { 0: { id: 30 } } });
  }
  expect(await lista("/facturas?page=99")).toMatchObject({ page: 2 });
  expect((await lista(`/facturas?q=${"a".repeat(5000)}`)).count).toBe(0);
});

test("a relation has its text, and nothing is a dash", async () => {
  await Cliente.get(ana.id).then((cliente) => ((cliente!.ultimaFacturaId = 1), cliente!.save()));
  expect((await lista("/clientes")).rows).toEqual([
    { id: 1, nombre: "Ana <b>", ultimaFactura: { id: 1, label: "factura #1" } },
    { id: 2, nombre: "José", ultimaFactura: null },
  ]);
  const page = await html("/clientes");
  expect(page).toContain("factura #1");
  expect(page).toContain("—");
  expect(page).not.toContain('role="search"');
});

test("a list can be limited", async () => {
  expect(await lista("/pagadas")).toMatchObject({ count: 1, rows: [{ id: 7 }] });
  expect(await lista("/pagadas?q=F8")).toMatchObject({ count: 0, rows: [] });
});

test("a wrong list fails when the app starts", () => {
  const con = (meta: object) => () =>
    class extends ListView {
      static meta = { model: Factura, columns: ["numero"], ...meta } as any;
    }.handler;
  expect(con({ columns: ["nada"] })).toThrow('no field "nada"');
  expect(con({ search: ["total"] })).toThrow("can't search");
  expect(con({ sort: "cliente" })).toThrow("can't be sorted");
  expect(con({ columns: [{ header: "x", sort: "nada", cell: () => "" }] })).toThrow('no field "nada"');
  expect(con({ serach: [] })).toThrow("serach");
  // @ts-expect-error: the names of the fields are checked
  ({ model: Factura, columns: ["nada"] }) satisfies ListMeta<typeof Factura>;
  // @ts-expect-error
  ({ model: Factura, columns: ["cliente.nada"] }) satisfies ListMeta<typeof Factura>;
  // @ts-expect-error
  ({ model: Factura, columns: ["numero"], sort: "cliente" }) satisfies ListMeta<typeof Factura>;
});

test("deletes only after confirming, and only if nothing depends on it", async () => {
  const eva = await Cliente.create({ nombre: "Eva", nit: "900123456-3" });
  expect(await html(`/clientes/${eva.id}/borrar`)).toContain("¿Quieres eliminar");
  expect(await Cliente.get(eva.id)).not.toBeNull();
  const deleted = await app.request(`/clientes/${eva.id}/borrar`, { method: "POST", headers: { Origin: "http://localhost" } });
  expect(deleted.status).toBe(303);
  expect(await Cliente.get(eva.id)).toBeNull();

  const page = await html(`/clientes/${ana.id}/borrar`);
  expect(page).toContain("Factura: 27");
  expect(page).not.toContain('type="submit"');
  const blocked = await app.request(`/clientes/${ana.id}/borrar`, { method: "POST", headers: { ...json.headers, Origin: "http://localhost" } });
  expect(blocked.status).toBe(409);
  expect(await blocked.json()).toMatchObject({ dependents: [{ label: "Factura", count: 27 }] });
  expect(await Cliente.get(ana.id)).not.toBeNull();

  expect((await app.request("/clientes/99/borrar")).status).toBe(404);
  expect((await app.request("/clientes/abc/borrar")).status).toBe(404);
  expect((await app.request("/clientes/1/borrar", { method: "PUT", headers: { Origin: "http://localhost" } })).status).toBe(405);
});

test("says that something depends on it, even without knowing what", async () => {
  // Without the models in init(), only the database knows.
  const sinModelos = new Sprout().init({ urls, models: {}, lang: "es" });
  const response = await sinModelos.request(`/clientes/${ana.id}/borrar`, { method: "POST", headers: { Origin: "http://localhost" } });
  expect(response.status).toBe(409);
  expect(await response.text()).toContain("Otros registros");
});
