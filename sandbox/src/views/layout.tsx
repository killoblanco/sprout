import { Button, Layout, Logo } from "@kevolution/sprout/ui";
import { FormView, type View } from "@kevolution/sprout/views";
import type { Context } from "hono";
import type { Child } from "hono/jsx";

const secciones = [
  { href: "/facturas", label: "Facturas", permiso: "factura.view" },
  { href: "/clientes/nuevo", label: "Nuevo cliente", permiso: "cliente.create" },
];

/** El menú y el pie de todas las páginas. */
export const pagina = (view: View, c: Context, contenido: Child) => (
  <Layout
    brand={
      <a href="/" class="flex items-center gap-2 underline-offset-4 hover:underline" translate="no">
        <Logo />
        Sprout
      </a>
    }
    lang={view.lang}
    path={c.req.path}
    items={[
      ...secciones.filter(({ permiso }) => view.can(permiso)),
      ...(view.can("admin.access") ? [{ href: "/admin", label: "Administración" }] : []),
    ]}
    footer={
      view.user ? (
        <>
          <span class="truncate px-2 text-muted-foreground">{view.user.name}</span>
          <form method="post" action="/logout" class="grid">
            <Button type="submit" variant="outline" size="sm">
              Cerrar sesión
            </Button>
          </form>
        </>
      ) : (
        <Button href="/login" variant="outline" size="sm">
          Iniciar sesión
        </Button>
      )
    }
  >
    {contenido}
  </Layout>
);

export class FormPage extends FormView {
  render(c: Context) {
    return pagina(this, c, this.renderForm());
  }
}
