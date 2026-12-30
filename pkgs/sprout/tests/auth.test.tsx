import { Hono, type Context } from "hono";
import { beforeEach, expect, test } from "vitest";
import { Sprout } from "..";
import { authModels, Role } from "../auth/models";
import { superuserStatements } from "../auth/superuser";
import { modelsIn } from "../migrations/generate";
import { type FormMeta, FormView, View, type ViewMeta } from "../views";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "./d1.mjs";
import * as models from "./models";
import { resetDatabase } from "./setup";

const { Cliente, User } = models;
const { UserRole, Session, Account } = authModels(User);

class Clientes extends View {
  static meta = { requires: "cliente.view" };
  render() {
    return (
      <p>
        {this.user!.name} {this.can("cliente.update") ? "edita" : "mira"}
      </p>
    );
  }
}

class Publica extends View {
  render() {
    return <p>{this.user?.name ?? "nadie"}</p>;
  }
}

class NuevoCliente extends FormView {
  static meta = { model: Cliente, fields: ["nombre", "nit"] } satisfies FormMeta<typeof Cliente>;
  success() {
    return "/clientes";
  }
}

class EditarCliente extends NuevoCliente {
  record(c: Context) {
    return Cliente.get(Number(c.req.param("id")));
  }
}

class Inexistente extends Publica {
  static meta = { requires: "cliente.veiw" };
}

const urls = new Hono()
  .get("/", Publica.handler)
  .get("/clientes", Clientes.handler)
  .all("/clientes/nuevo", NuevoCliente.handler)
  .all("/clientes/:id", EditarCliente.handler)
  .get("/inexistente", Inexistente.handler);

const origin = "http://localhost";
const password = "correcta-123";
let app: Hono;
let ip = 0;

/** A browser: keeps the cookies and has its own IP. */
const browser = () => {
  const cookies = new Map<string, string>();
  const address = `10.0.0.${++ip}`;
  const request = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers({ Origin: origin, "cf-connecting-ip": address, ...(init.headers as object) });
    if (cookies.size > 0) headers.set("Cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const response = await app.request(path, { ...init, headers });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/)!;
      if (/max-age=0/i.test(cookie)) cookies.delete(name!);
      else cookies.set(name!, value!);
    }
    return response;
  };
  const post = (path: string, values: Record<string, string> | [string, string][], headers = {}) =>
    request(path, { method: "POST", body: new URLSearchParams(values), headers });
  const api = (path: string, body: object, headers = {}) =>
    request(`/api/auth${path}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers } });
  return { cookies, get: (path: string, headers = {}) => request(path, { headers }), post, api, login: (email: string, pass = password) => post("/login", { email, password: pass }) };
};

const createSuperuser = async (email = "Jefa@Example.com") => {
  for (const { sql, params } of await superuserStatements(modelsIn(models), { name: "Jefa", email, password })) {
    sqlite.prepare(sql).run(...params);
  }
};

/** Creates a user through the admin, as a person would. */
const createUser = async (email: string, permissions: string[], more: Record<string, string> = {}) => {
  const jefa = browser();
  await jefa.login("jefa@example.com");
  const role = await Role.create({ name: `Rol de ${email}`, permissions });
  const response = await jefa.post("/admin/users/new", { name: "Ana", email, password, active: "on", roles: String(role.id), ...more });
  expect(response.status).toBe(303);
  return (await User.list({ email }))[0]!;
};

beforeEach(async () => {
  await resetDatabase();
  app = new Sprout().init({ urls, models, auth: {}, lang: "es" });
  await createSuperuser();
});

test("without a session, asks to log in and then goes back", async () => {
  const jefa = browser();
  const refused = await jefa.get("/clientes?a=1&b=2");
  expect(refused.status).toBe(303);
  expect(refused.headers.get("Location")).toBe("/login?next=%2Fclientes%3Fa%3D1%26b%3D2");
  expect((await jefa.get("/clientes", { Accept: "application/json" })).status).toBe(401);

  const entered = await jefa.post(refused.headers.get("Location")!, { email: " JEFA@example.com ", password });
  expect(entered.status).toBe(303);
  expect(entered.headers.get("Location")).toBe(`${origin}/clientes?a=1&b=2`);
  expect(entered.headers.getSetCookie().join()).toMatch(/HttpOnly/i);

  const page = await jefa.get("/clientes");
  expect(await page.text()).toContain("Jefa edita");
  expect(page.headers.get("Cache-Control")).toContain("no-store");
  expect(await (await browser().get("/")).text()).toContain("nadie");

  expect((await jefa.get("/logout")).status).toBe(200);
  expect(await (await jefa.get("/")).text()).toContain("Jefa");
  await jefa.post("/logout", {});
  expect((await jefa.get("/clientes")).status).toBe(303);
  expect(await Session.list()).toEqual([]);
});

test("the cookie is secure over https", async () => {
  const response = await app.request("https://sprout.example/login", {
    method: "POST",
    body: new URLSearchParams({ email: "jefa@example.com", password }),
    headers: { Origin: "https://sprout.example", "cf-connecting-ip": "10.1.1.1" },
  });
  expect(response.headers.getSetCookie().join()).toMatch(/__Secure-.*Secure/);
});

test("the login never sends people to another site", async () => {
  for (const next of ["https://malo.example", "//malo.example", "/\\malo.example", "/..//malo.example", "javascript:alert(1)", "\t//malo.example"]) {
    const response = await browser().post(`/login?next=${encodeURIComponent(next)}`, { email: "jefa@example.com", password });
    expect(new URL(response.headers.get("Location")!).origin).toBe(origin);
  }
});

test("a wrong login says the same for any reason, and has a limit", async () => {
  const intruder = browser();
  const answers = [await intruder.login("jefa@example.com", "mala-12345"), await intruder.login("nadie@example.com"), await intruder.login("")];
  for (const answer of answers) {
    expect(answer.status).toBe(401);
    expect(await answer.text()).toContain("El correo o la contraseña no son correctos");
  }
  expect((await intruder.login("jefa@example.com")).status).toBe(429);
  expect((await browser().login("jefa@example.com")).status).toBe(303);
});

test("each role allows its permissions, and changes are immediate", async () => {
  const user = await createUser("ana@example.com", ["cliente.view"]);
  const ana = browser();
  await ana.login("ana@example.com");
  expect(await (await ana.get("/clientes")).text()).toContain("Ana mira");

  const cliente = await Cliente.create({ nombre: "Uno", nit: "900123456-7" });
  const datos = { nombre: "Dos", nit: "900123456-8" };
  expect((await ana.get("/clientes/nuevo")).status).toBe(403);
  expect((await ana.post("/clientes/nuevo", datos)).status).toBe(403);
  expect((await ana.post(`/clientes/${cliente.id}`, datos, { Accept: "application/json" })).status).toBe(403);
  // It doesn't reveal which records exist.
  expect((await ana.get("/clientes/99")).status).toBe(403);
  expect(await Cliente.list()).toMatchObject([{ nombre: "Uno" }]);

  const otro = await Role.create({ name: "Otro", permissions: ["cliente.update", "borrada.view"] });
  await UserRole.create({ userId: user.id, roleId: otro.id });
  expect((await ana.post(`/clientes/${cliente.id}`, datos)).status).toBe(303);
  expect((await ana.get("/clientes")).status).toBe(200);
  expect((await ana.get("/clientes/nuevo")).status).toBe(403);
});

test("a permission that doesn't exist fails for everyone, instead of being refused in silence", async () => {
  const errors = new Hono().route("", app).onError((error, c) => c.text(error.message, 500));
  expect(await (await errors.request("/inexistente")).text()).toContain('"cliente.veiw" doesn\'t exist');
  expect(() => class extends View { static meta = { requires: "logn" } }.handler).toThrow('requires "logn"');

  const sinAuth = new Sprout().init({ urls }).onError((error, c) => c.text(error.message, 500));
  expect(await (await sinAuth.request("/clientes")).text()).toContain("init() has no auth");
});

test("the home of the admin counts what there is and says what is missing", async () => {
  const jefa = browser();
  await jefa.login("jefa@example.com");
  const home = async () => (await (await jefa.get("/admin")).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  expect(await home()).toContain("Todavía no hay roles");

  const ana = await createUser("ana@example.com", ["cliente.view", "ya.no.existe"]);
  await User.create({ name: "Eva", email: "eva@example.com" });
  await User.create({ name: "Baja", email: "baja@example.com", active: false });
  await Role.create({ name: "Vacío", permissions: ["ya.no.existe"] });
  await Cliente.create({ nombre: "Uno", nit: "900123456-7" });
  // One that expired doesn't count, and neither does a second one of the same person.
  await Session.create({ userId: ana.id, token: "vieja", expiresAt: new Date(Date.now() - 1000) });

  const page = await home();
  expect(page).toContain("Usuarios activos 3 de 4 en total");
  expect(page).toContain("Con sesión abierta 1 ");
  expect(page).toContain("Superusuarios 1 ");
  expect(page).toContain("Eva No tiene ningún rol");
  expect(page).toContain("Vacío Rol sin permisos");
  expect(page).not.toContain("Ana No tiene");
  expect(page).not.toContain("Baja No tiene");
  expect(page).toMatch(/Cliente 1 /);
  expect(page).not.toContain("Todavía no hay roles");

  for (let i = 0; i < 6; i++) await User.create({ name: `U${i}`, email: `u${i}@example.com` });
  expect(await home()).toContain("Y 2 más sin rol");
});

test("a view can't lose by accident what its base requires", async () => {
  class Titulada extends Clientes {
    static meta = { requires: "cliente.view", title: "Otra" };
  }
  class Privada extends View {
    static meta: ViewMeta = { requires: "login" };
    render() {
      return <p>privado</p>;
    }
  }
  class SoloTitulo extends Privada {
    static meta = { title: "Sin requires" };
  }
  app = new Sprout().init({ urls: new Hono().get("/a", Titulada.handler).get("/b", SoloTitulo.handler), models, auth: {} });
  expect((await app.request("/a")).status).toBe(303);
  expect((await app.request("/b")).status).toBe(303);
});

test("only superusers enter the admin", async () => {
  await createUser("ana@example.com", ["user.update", "user.create", "cliente.view"]);
  const ana = browser();
  await ana.login("ana@example.com");
  for (const path of ["/admin", "/admin/users", "/admin/users/new", "/admin/users/1", "/admin/roles", "/admin/roles/new", "/admin/roles/1"]) {
    expect((await ana.get(path)).status).toBe(403);
    expect((await browser().get(path)).status).toBe(303);
  }
  expect((await ana.post("/admin/users/2", { name: "Ana", email: "ana@example.com", active: "on", superuser: "on" })).status).toBe(403);
  expect((await ana.post("/admin/roles/1", { name: "x", permissions: "cliente.delete" })).status).toBe(403);
  expect(await Role.get(1)).toMatchObject({ permissions: ["user.update", "user.create", "cliente.view"] });
});

test("nobody can sign up or give themselves permissions through the API", async () => {
  const intruder = browser();
  const datos = { name: "Yo", email: "yo@example.com", password, superuser: true };
  expect((await intruder.api("/sign-up/email", datos)).status).toBe(400);
  expect(await User.list({ email: "yo@example.com" })).toEqual([]);

  await createUser("ana@example.com", []);
  const ana = browser();
  expect((await ana.api("/sign-in/email", { email: "ana@example.com", password })).status).toBe(200);
  await ana.api("/update-user", { name: "Ana María", superuser: true, active: true });
  expect((await User.list({ email: "ana@example.com" }))[0]).toMatchObject({ superuser: false });
});

test("open sign-up is possible, without choosing what they can do", async () => {
  app = new Sprout().init({ urls, models, auth: { emailAndPassword: { enabled: true, disableSignUp: false } } });
  const nuevo = browser();
  await nuevo.api("/sign-up/email", { name: "Yo", email: "yo@example.com", password, superuser: true, active: true });
  expect((await User.list({ email: "yo@example.com" })).every((user) => !user.superuser)).toBe(true);
  expect((await nuevo.api("/sign-up/email", { name: "Yo", email: "yo2@example.com", password })).status).toBe(200);
  expect((await nuevo.get("/clientes")).status).toBe(403);
});

test("rejects requests from other sites", async () => {
  const jefa = browser();
  await jefa.login("jefa@example.com");
  const foreign = { Origin: "https://malo.example" };
  expect((await jefa.post("/clientes/nuevo", { nombre: "x", nit: "900123456-7" }, foreign)).status).toBe(403);
  expect((await jefa.post("/logout", {}, foreign)).status).toBe(403);
  expect((await jefa.api("/sign-out", {}, foreign)).status).toBe(403);
  expect((await browser().post("/login", { email: "jefa@example.com", password }, foreign)).status).toBe(403);
  // Without cookies too, as the form of another site would do to log someone into another account.
  expect((await browser().post("/api/auth/sign-in/email", { email: "jefa@example.com", password }, foreign)).status).toBe(403);
  expect((await jefa.get("/clientes")).status).toBe(200);
});

test("the admin creates roles with the permissions that exist", async () => {
  const jefa = browser();
  await jefa.login("jefa@example.com");
  const page = await (await jefa.get("/admin/roles/new")).text();
  expect(page).toContain('value="factura.aprobar"');
  expect(page).toContain("Aprobar");
  expect(page).not.toContain("session.view");

  const marked: [string, string][] = [["name", "Contador"], ["permissions", "factura.view"], ["permissions", "factura.aprobar"]];
  expect((await jefa.post("/admin/roles/new", marked)).status).toBe(303);
  expect(await Role.get(1)).toMatchObject({ name: "Contador", permissions: ["factura.view", "factura.aprobar"] });
  expect(await (await jefa.get("/admin/roles/1")).text()).toMatch(/value="factura.aprobar" checked/);

  expect((await jefa.post("/admin/roles/new", { name: "Otro", permissions: "session.view" })).status).toBe(422);
  expect((await jefa.post("/admin/roles/1", { name: "Contador" })).status).toBe(303);
  expect(await Role.get(1)).toMatchObject({ permissions: [] });
});

test("the admin edits users: roles, password and access", async () => {
  const user = await createUser("ana@example.com", ["cliente.view"]);
  const [jefa, ana] = [browser(), browser()];
  await jefa.login("jefa@example.com");
  await ana.login("ana@example.com");
  const path = `/admin/users/${user.id}`;
  const datos = { name: "Ana", email: "ana@example.com", active: "on" };

  const page = await (await jefa.get(path)).text();
  expect(page).toMatch(/name="roles" value="1" checked/);
  expect(page).toMatch(/type="password"[^>]*value=""/);
  expect(await (await jefa.get("/admin/users")).text()).toContain("Rol de ana@example.com");

  // Without a password it keeps the current one, and the session.
  expect((await jefa.post(path, { ...datos, password: "", roles: "1" })).status).toBe(303);
  expect((await ana.get("/clientes")).status).toBe(200);
  expect((await jefa.post(path, datos)).status).toBe(303);
  expect((await ana.get("/clientes")).status).toBe(403);

  const short = await jefa.post(path, { ...datos, password: "corta" });
  expect(short.status).toBe(422);
  expect(await short.text()).not.toContain("corta");

  // Spaces are part of a password. Changing it closes the sessions.
  await jefa.post(path, { ...datos, password: " nueva-1234 " });
  expect((await ana.get("/clientes")).status).toBe(303);
  expect((await ana.login("ana@example.com", " nueva-1234 ")).status).toBe(303);
  expect(await Account.list({ userId: user.id })).toHaveLength(1);

  await jefa.post(path, { name: "Ana", email: "ana@example.com" });
  expect((await ana.get("/clientes")).status).toBe(303);
  const refused = await browser().login("ana@example.com", " nueva-1234 ");
  expect(refused.status).toBe(401);
  expect(refused.headers.getSetCookie()).toEqual([]);

  // The API of Better Auth doesn't know about `active`, but the session it gives is worthless.
  const directa = browser();
  await directa.api("/sign-in/email", { email: "ana@example.com", password: " nueva-1234 " });
  await directa.api("/update-user", { name: "Ana", active: true });
  expect(await User.get(user.id)).toMatchObject({ active: false });
  expect((await directa.get("/clientes")).status).toBe(303);
});

test("the last superuser can't be removed", async () => {
  const jefa = browser();
  await jefa.login("jefa@example.com");
  const datos = { name: "Jefa", email: "jefa@example.com" };
  for (const kept of ["active", "superuser"]) {
    const response = await jefa.post("/admin/users/1", { ...datos, [kept]: "on" });
    expect(response.status).toBe(422);
    expect(await response.text()).toContain("Es el último superusuario activo");
  }
  await createSuperuser("otra@example.com");
  expect((await jefa.post("/admin/users/1", { ...datos, active: "on" })).status).toBe(303);
  expect((await jefa.get("/admin")).status).toBe(403);
});

test("createsuperuser also recovers an existing user", async () => {
  await createUser("ana@example.com", []);
  await createSuperuser("ANA@example.com");
  expect(await User.list()).toHaveLength(2);
  const ana = browser();
  await ana.login("ana@example.com");
  expect((await ana.get("/admin")).status).toBe(200);
  await expect(superuserStatements(modelsIn(models), { name: "x", email: "x", password })).rejects.toThrow("email");
  await expect(superuserStatements(modelsIn(models), { name: "x", email: "x@example.com", password: "1" })).rejects.toThrow("password");
});
