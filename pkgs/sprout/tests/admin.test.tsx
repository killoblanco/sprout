import { Hono } from "hono";
import { beforeEach, expect, test } from "vitest";
import { Sprout } from "..";
import { Admin, type AdminMeta, ModelAdmin, RoleAdmin, UserAdmin } from "../admin";
import { authModels, Role } from "../auth/models";
import { Model } from "../models";
import { TextField } from "../models/fields";
import { browserOf, createSuperuser, password } from "./browser";
import * as models from "./models";
import { resetDatabase } from "./setup";

const { Cliente, Factura, User } = models;
const { UserRole, Account, Session } = authModels(User);

class FacturaAdmin extends ModelAdmin {
  static meta = {
    model: Factura,
    title: "Facturas",
    columns: ["numero", "cliente", "total", { header: "NIT", cell: (factura) => factura.cliente.nit }],
    search: ["numero", "cliente.nombre"],
    sort: "-total",
    fields: ["numero", "cliente", "total"],
  } satisfies AdminMeta<typeof Factura>;
}

class ClienteAdmin extends ModelAdmin {
  static meta = { model: Cliente, search: ["nombre"] } satisfies AdminMeta<typeof Cliente>;

  // Each person only manages the clients that have their name in the note, except superusers.
  query() {
    return this.user.superuser ? Cliente.where({}) : Cliente.where({ nota: this.user.name });
  }
}

const crear = (admin: Record<string, unknown> = { FacturaAdmin, ClienteAdmin }) =>
  new Sprout().init({ urls: new Hono(), models, admin, auth: {}, lang: "es" });

let app: Hono;
let jefa: ReturnType<typeof browserOf>;

/** A user with these permissions, already logged in. */
const entrar = async (name: string, permissions: string[]) => {
  const email = `${name.toLowerCase()}@example.com`;
  const role = await Role.create({ name: `Rol de ${name}`, permissions });
  const created = await jefa.post("/admin/user/new", { name, email, password, active: "on", roles: String(role.id) });
  expect(created.status).toBe(303);
  const person = browserOf(app);
  await person.login(email);
  return person;
};

const cliente = (nombre: string, n: number, nota: string | null = null) => Cliente.create({ nombre, nit: `900123456-${n}`, nota });
const texto = async (response: Promise<Response>) => (await response).text();
const json = { Accept: "application/json" };

beforeEach(async () => {
  await resetDatabase();
  app = crear();
  await createSuperuser();
  jefa = browserOf(app);
  await jefa.login("jefa@example.com");
});

test("creates, lists, edits and deletes without writing views", async () => {
  const eva = await cliente("Eva", 1);
  expect((await jefa.post("/admin/factura/new", { numero: "F-1", clienteId: String(eva.id), total: "1500,5" })).headers.get("Location")).toBe("/admin/factura");

  const list = await texto(jefa.get("/admin/factura?q=eva"));
  expect(list).toContain("<title>Facturas · Sprout</title>");
  expect(list).toMatch(/<a href="\/admin\/factura\/1"[^>]*>F-1<\/a>/);
  expect(list).toContain("1.500,50");
  expect(list).toContain("900123456-1");
  expect(list).toContain("Crear factura");
  expect(list).toContain('href="/admin/cliente"');

  const edit = await texto(jefa.get("/admin/factura/1"));
  expect(edit).toContain("Editar factura");
  expect(edit).toContain('href="/admin/factura/1/delete"');
  expect(edit).not.toContain('name="cuotas"');
  expect((await jefa.post("/admin/factura/1", { numero: "F-2", clienteId: String(eva.id), total: "1" })).status).toBe(303);
  expect(await Factura.get(1)).toMatchObject({ numero: "F-2", total: 100 });

  // The client has an invoice.
  const blocked = await jefa.post(`/admin/cliente/${eva.id}/delete`, {});
  expect(blocked.status).toBe(409);
  expect(await blocked.text()).toContain("Factura: 1");
  expect((await jefa.post("/admin/factura/1/delete", {})).status).toBe(303);
  expect((await jefa.post(`/admin/cliente/${eva.id}/delete`, {})).status).toBe(303);
  expect(await Cliente.count()).toBe(0);
});

test("only shows what is registered", async () => {
  app = crear({});
  await jefa.login("jefa@example.com");
  jefa = browserOf(app);
  await jefa.login("jefa@example.com");
  expect((await jefa.get("/admin")).status).toBe(200);
  expect((await jefa.get("/admin/factura")).status).toBe(404);
  expect(await texto(jefa.get("/admin"))).not.toContain("/admin/factura");
});

test("every page needs the permission of the admin and the one of the model", async () => {
  await cliente("Eva", 1, "Ana");
  await Factura.create({ numero: "F-1", total: 1, clienteId: 1 });
  const todos = ["view", "create", "update", "delete"].flatMap((action) => [`cliente.${action}`, `factura.${action}`]);
  const paginas = ["", "/cliente", "/cliente/new", "/cliente/1", "/cliente/1/delete", "/factura", "/factura/new", "/factura/1", "/factura/1/delete"];

  // The permissions of the models are not enough, in any page nor as JSON.
  const ana = await entrar("Ana", todos);
  const nadie = browserOf(app);
  for (const pagina of paginas) {
    const path = `/admin${pagina}`;
    expect((await ana.get(path)).status, path).toBe(403);
    expect((await ana.get(path, json)).status, path).toBe(403);
    expect((await nadie.get(path)).status, path).toBe(303);
    expect((await nadie.get(path, json)).status, path).toBe(401);
  }
  expect((await ana.post("/admin/factura/1/delete", {})).status).toBe(403);

  // Neither is the one of the admin.
  const luis = await entrar("Luis", ["admin.access", "factura.view"]);
  const visibles = ["", "/factura"];
  for (const pagina of paginas) expect((await luis.get(`/admin${pagina}`)).status, pagina).toBe(visibles.includes(pagina) ? 200 : 403);
  for (const [path, body] of [["new", { numero: "x", clienteId: "1", total: "1" }], ["1", { numero: "x" }], ["1/delete", {}]] as const) {
    expect((await luis.post(`/admin/factura/${path}`, body)).status, path).toBe(403);
  }
  expect(await Factura.list()).toMatchObject([{ numero: "F-1" }]);

  // They only see what they can use.
  const home = await texto(luis.get("/admin"));
  expect(home).toContain('href="/admin/factura"');
  for (const hidden of ["/admin/cliente", "/admin/user", "/admin/role", "jefa@example.com"]) expect(home).not.toContain(hidden);
  const list = await texto(luis.get("/admin/factura"));
  expect(list).toContain("F-1");
  for (const hidden of ["/admin/factura/new", 'href="/admin/factura/1"']) expect(list).not.toContain(hidden);
});

test("users and roles are only for superusers, whatever the permissions", async () => {
  const luis = await entrar("Luis", ["admin.access", "user.view", "user.create", "user.update", "user.delete"]);
  for (const path of ["user", "user/new", "user/1", "role", "role/new", "role/1", "role/1/delete"]) {
    expect((await luis.get(`/admin/${path}`)).status, path).toBe(403);
  }
  expect((await luis.post("/admin/user/2", { name: "Luis", email: "luis@example.com", active: "on", superuser: "on" })).status).toBe(403);
  expect((await luis.post("/admin/role/1", { name: "x", permissions: "cliente.delete" })).status).toBe(403);
  expect((await User.get(2))!.superuser).toBe(false);
  // Users are deactivated.
  expect((await jefa.get("/admin/user/2/delete")).status).toBe(404);
  expect((await jefa.post("/admin/user/2/delete", {})).status).toBe(404);
});

test("query() limits the list, the totals, the form and the deletion", async () => {
  const [suyo, ajeno] = [await cliente("Eva", 1, "Ana"), await cliente("Iván", 2)];
  const ana = await entrar("Ana", ["admin.access", "cliente.view", "cliente.update", "cliente.delete"]);
  const list = await texto(ana.get("/admin/cliente"));
  expect(list).toContain("Eva");
  expect(list).not.toContain("Iván");
  expect(list).toContain("1 registro<");
  expect(await (await ana.get("/admin/cliente?q=ivan", json)).json()).toMatchObject({ count: 0, rows: [] });
  expect(await (await jefa.get("/admin/cliente?q=ivan", json)).json()).toMatchObject({ count: 1 });

  const datos = { nombre: "Otro", nit: "900123456-9" };
  expect((await ana.get(`/admin/cliente/${ajeno.id}`)).status).toBe(404);
  expect((await ana.post(`/admin/cliente/${ajeno.id}`, datos)).status).toBe(404);
  expect((await ana.post(`/admin/cliente/${ajeno.id}/delete`, {})).status).toBe(404);
  expect(await Cliente.get(ajeno.id)).toMatchObject({ nombre: "Iván" });
  expect((await ana.post(`/admin/cliente/${suyo.id}/delete`, {})).status).toBe(303);
});

test("the lists of users and roles can be empty", async () => {
  expect(await texto(jefa.get("/admin/role"))).toContain("Todavía no hay nada aquí.");
  expect(await texto(jefa.get("/admin/user?q=zzz"))).toContain("Nada coincide con «zzz».");
});

test("deleting a role takes it away from its users", async () => {
  await cliente("Eva", 1, "Ana");
  const ana = await entrar("Ana", ["admin.access", "cliente.view"]);
  expect((await ana.get("/admin/cliente")).status).toBe(200);
  expect(await texto(jefa.get("/admin/role"))).toMatch(/Rol de Ana<\/a>.*tabular-nums">2<.*tabular-nums">1</s);

  expect(await texto(jefa.get("/admin/role/1/delete"))).toContain("Un usuario tiene este rol y perderá sus permisos.");
  expect(await Role.count()).toBe(1);
  expect((await jefa.post("/admin/role/1/delete", {})).status).toBe(303);
  expect(await Role.count()).toBe(0);
  expect(await UserRole.count()).toBe(0);
  expect((await ana.get("/admin/cliente")).status).toBe(403);
});

test("save() and the classes of users can be extended", async () => {
  class Mayusculas extends ModelAdmin {
    static meta = { model: Cliente, fields: ["nombre", "nit"] } satisfies AdminMeta<typeof Cliente>;
    save(values: any, record: any, c: any) {
      return super.save({ ...values, nombre: values.nombre.toUpperCase(), nota: this.user.name }, record, c);
    }
  }
  class Personas extends UserAdmin {
    static meta = { title: "Personas" };
  }
  class Panel extends Admin {
    static meta = { title: "Mi empresa", path: "/panel" };
  }
  app = crear({ Mayusculas, Personas, Panel });
  jefa = browserOf(app);
  await jefa.login("jefa@example.com");

  expect((await jefa.get("/admin")).status).toBe(404);
  expect((await jefa.post("/panel/cliente/new", { nombre: "eva", nit: "900123456-1", nota: "x" })).headers.get("Location")).toBe("/panel/cliente");
  expect(await Cliente.list()).toMatchObject([{ nombre: "EVA", nota: "Jefa" }]);
  const page = await texto(jefa.get("/panel/user"));
  expect(page).toContain("<title>Personas · Mi empresa</title>");
  expect(page).toContain("jefa@example.com");
  expect(page).not.toContain('"/admin');
  expect(await texto(jefa.get("/panel"))).not.toContain('"/admin');
});

test("mountAdmin() can be replaced", async () => {
  class SinAdmin extends Sprout {
    protected override mountAdmin() {}
  }
  app = new SinAdmin().init({ models, auth: {} });
  jefa = browserOf(app);
  await jefa.login("jefa@example.com");
  expect((await jefa.get("/admin")).status).toBe(404);
});

test("a wrong admin fails when the app starts", () => {
  const con = (meta: object, Base: any = ModelAdmin) => () =>
    crear({
      Malo: class Malo extends Base {
        static meta = meta;
      },
    });
  class Otro extends Model {
    static meta = { table: "otro" };
    nombre = new TextField();
  }
  class Admins extends Model {
    static meta = { table: "admin" };
    nombre = new TextField();
  }

  expect(con({ model: User })).toThrow("Extend UserAdmin instead of ModelAdmin");
  expect(con({ model: Role })).toThrow("Extend RoleAdmin instead of ModelAdmin");
  for (const model of [Account, Session, UserRole]) expect(con({ model })).toThrow("only for Sprout");
  expect(con({ model: Otro })).toThrow("not in your models");
  expect(con({ model: Cliente, columnas: [] })).toThrow("columnas");
  expect(con({ model: Cliente, columns: ["nada"] })).toThrow('no field "nada"');
  expect(con({ path: "admin" }, Admin)).toThrow("The path of the admin");
  expect(() => crear({ FacturaAdmin, Otra: class Otra extends FacturaAdmin {} })).toThrow("manage the same model");
  expect(() => crear({ A: class A extends RoleAdmin {}, B: class B extends RoleAdmin {} })).toThrow("Only one class can extend RoleAdmin");
  expect(() => new Sprout().init({ models: { ...models, Admins }, admin: {}, auth: {} })).toThrow('"admin"');
});
