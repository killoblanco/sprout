import { Hono } from "hono";
import type { Child } from "hono/jsx";
import { beforeAll, expect, test } from "vitest";
import { Sprout } from "..";
import { Role } from "../auth/models";
import { superuserStatements } from "../auth/superuser";
import { modelsIn } from "../migrations/generate";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  DataTable,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Layout,
  Logo,
  Select,
  stylesheet,
  Table,
  Textarea,
} from "../ui";
// @ts-ignore: plain JavaScript, it needs Node's types
import { compile } from "../ui/build.mjs";
import { css, version } from "../ui/stylesheet";
import { type FormMeta, FormView, LoginView, View } from "../views";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "./d1.mjs";
import * as models from "./models";
import { resetDatabase } from "./setup";

const { Factura } = models;

class Portada extends View {
  render() {
    return <p>hola</p>;
  }
}

class NuevaFactura extends FormView {
  static meta = {
    title: "Nueva",
    requires: "public",
    model: Factura,
    fields: ["numero", "total", "estado", "activa", "creada", "cliente"],
  } satisfies FormMeta<typeof Factura>;
  success() {
    return "/";
  }
}

/** An app that replaces the login with its own HTML and its own styles. */
class OtroLogin extends LoginView {
  static meta = { styles: "app" as const };
}

const urls = new Hono()
  .get("/", Portada.handler)
  .all("/nueva", NuevaFactura.handler)
  .all("/otro-login", OtroLogin.handler);
const init = (ui?: { css?: string; theme?: string }) => new Sprout().init({ urls, models, auth: {}, lang: "es", ui });

const origin = "http://localhost";
const app = init({ css: "/app.css", theme: "/theme.css" });
const post = (path: string, values: Record<string, string>) =>
  app.request(path, { method: "POST", body: new URLSearchParams(values), headers: { Origin: origin } });
const stylesOf = (page: string) => [...page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(([, href]) => href);
const render = async (content: Child) => String(await (<>{content}</>).toString());

const everything = () => (
  <Layout brand={<Logo />} items={[{ href: "/a", label: "A" }, { href: "/a/b", label: "B" }, { label: "C", items: [{ href: "/c", label: "D" }] }]} path="/a/b/c" lang="es-CO" footer="pie">
    {(["default", "secondary", "outline", "ghost", "destructive", "link"] as const).map((variant) => (
      <Button variant={variant}>x</Button>
    ))}
    {(["default", "sm", "lg", "icon"] as const).map((size) => (
      <Button size={size} href="/x">
        x
      </Button>
    ))}
    {(["default", "secondary", "outline", "destructive"] as const).map((variant) => (
      <Badge variant={variant}>x</Badge>
    ))}
    <Alert>x</Alert>
    <Alert variant="destructive">x</Alert>
    <Card>
      <CardHeader>
        <CardTitle>x</CardTitle>
        <CardDescription>x</CardDescription>
      </CardHeader>
      <CardFooter>x</CardFooter>
    </Card>
    <Label>
      <Checkbox name="a" /> x
    </Label>
    <Input name="b" type="email" />
    <Textarea name="c" />
    <Select name="d" />
    <Table />
    <DataTable rows={[{ n: 1 }]} columns={[{ header: "N", numeric: true, cell: ({ n }) => n }]} />
    <DataTable rows={[]} columns={[]} empty="Nada" />
    {["Uno", "Dos"].map((title) => (
      <Dialog>
        <DialogTrigger variant="destructive">{title}</DialogTrigger>
        <DialogContent>
          <DialogTitle>{title}</DialogTitle>
          <DialogFooter>
            <DialogClose>x</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ))}
    <DropdownMenu>
      <DropdownMenuTrigger>x</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem href="/x">x</DropdownMenuItem>
        <DropdownMenuItem type="submit">x</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </Layout>
);

/** The pages of Sprout, as a superuser sees them. */
const pages = async () => {
  const login = await post("/login", { email: "jefa@example.com", password: "correcta-123" });
  const Cookie = login.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
  const paths = ["/admin", "/admin/user", "/admin/user/1", "/admin/user/new", "/admin/role", "/admin/role/new", "/logout", "/nueva"];
  return Promise.all(
    paths.map(async (path) => {
      const response = await app.request(path, { headers: { Cookie } });
      expect([path, response.status]).toEqual([path, 200]);
      return response.text();
    }),
  );
};

beforeAll(async () => {
  await resetDatabase();
  const jefa = { name: "Jefa", email: "jefa@example.com", password: "correcta-123" };
  for (const { sql, params } of await superuserStatements(modelsIn(models), jefa)) sqlite.prepare(sql).run(...params);
});

test("the compiled stylesheet is up to date: run `pnpm build:css`", async () => {
  const { css: expected } = await import(`data:text/javascript,${encodeURIComponent(compile())}`);
  expect(css === expected).toBe(true);
});

test("every class in the pages and the components has its rule", async () => {
  const withoutRoles = await pages();
  await Role.create({ name: "Contador", permissions: ["factura.view", "ya.no.existe"] });
  const wrong = await (await post("/nueva", { numero: "", total: "x" })).text();
  const html = [...withoutRoles, ...(await pages()), wrong, await (await app.request("/login")).text(), await render(everything())];

  const used = new Set(html.flatMap((page) => [...page.matchAll(/ class="([^"]*)"/g)].flatMap(([, names]) => names!.split(/\s+/))));
  const unescape = (name: string) => name.replaceAll("&amp;", "&").replaceAll("&gt;", ">");
  const missing = [...used].filter(Boolean).map(unescape).filter((name) => !css.includes(`.${name.replace(/[^\w-]/g, "\\$&")}`));
  expect(used.size).toBeGreaterThan(100);
  expect(missing).toEqual([]);
});

test("serves the stylesheet, and the browser keeps it only with its version", async () => {
  const response = await app.request(stylesheet);
  expect(response.headers.get("Content-Type")).toBe("text/css; charset=utf-8");
  expect(response.headers.get("Cache-Control")).toContain("immutable");
  expect(await response.text()).toBe(css);
  expect(stylesheet).toContain(version);
  expect((await app.request("/_sprout/ui.css?v=old")).headers.get("Cache-Control")).toBe("no-cache");
});

test("the app and Sprout don't share their styles", async () => {
  const styles = async (path: string, from = app) => stylesOf(await (await from.request(path)).text());
  expect(await styles("/")).toEqual(["/app.css"]);
  expect(await styles("/nueva")).toEqual(["/app.css"]);
  expect(await styles("/login")).toEqual([stylesheet, "/theme.css"]);
  expect(await styles("/otro-login")).toEqual(["/app.css"]);
  expect(await styles("/", init())).toEqual([]);
  expect(await styles("/login", init())).toEqual([stylesheet]);

  // @ts-expect-error: it isn't one of the two
  class Mala extends View {
    static meta = { styles: "bootstrap" };
  }
  expect(() => Mala.handler).toThrow('"bootstrap"');
});

test("the pages of Sprout carry its name, and the ones of the app don't", async () => {
  const login = await (await app.request("/login")).text();
  expect(login).toContain("<title>Iniciar sesión · Sprout</title>");
  expect(login).toContain('<link rel="icon" href="data:image/svg+xml,');
  const own = await (await app.request("/nueva")).text();
  expect(own).toContain("<title>Nueva</title>");
  expect(own).not.toContain('rel="icon"');
});

test("each dialog opens and names its own", async () => {
  const html = await render(everything());
  const opens = [...html.matchAll(/command="show-modal" commandfor="([^"]+)"/g)].map(([, id]) => id);
  expect(new Set(opens).size).toBe(2);
  for (const id of opens) {
    expect(html).toContain(`<dialog id="${id}"`);
    expect(html).toContain(`aria-labelledby="${id}-title"`);
    expect(html).toContain(`<h2 id="${id}-title"`);
  }
});

test("the menu marks only the closest page", async () => {
  const html = await render(everything());
  expect(html.match(/aria-current="[^"]+"/g)).toEqual(['aria-current="true"']);
  expect(html).toMatch(/<a href="\/a\/b" aria-current="true"/);
  expect(html).toContain("Saltar al contenido");
});

test("after an error, the focus goes to the first wrong field, which says why", async () => {
  expect(await (await app.request("/nueva")).text()).not.toContain("autofocus");

  const page = await (await post("/nueva", { numero: "F-1", total: "x", clienteId: "" })).text();
  const focused = page.match(/<(input|select)[^>]*autofocus[^>]*>/g)!;
  expect(focused).toHaveLength(1);
  expect(focused[0]).toContain('name="total"');
  expect(focused[0]).toContain('aria-invalid="true"');
  const [, id] = focused[0]!.match(/aria-describedby="([^"]+)"/)!;
  expect(page).toContain(`<p id="${id}"`);

  // Every control has a label.
  for (const [, control] of page.matchAll(/<(?:input|select)[^>]* id="([^"]+)"/g)) {
    expect(page).toMatch(new RegExp(`for="${control}"|<label[^>]*><input[^>]* id="${control}"`));
  }
});

test("the components reject what they don't know", () => {
  // @ts-expect-error: there is no such variant
  <Button variant="primario" />;
  // @ts-expect-error: it is `class`
  <Button className="mt-4" />;
  // @ts-expect-error: the rows have no `otro`
  <DataTable rows={[{ n: 1 }]} columns={[{ header: "N", cell: (row) => row.otro }]} />;
});
