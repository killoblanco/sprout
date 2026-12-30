import { Badge, Button } from "@kevolution/sprout/ui";
import { type FormMeta, type ListMeta, ListView } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { Factura } from "../models";
import { FormPage, pagina } from "./layout";

const colores = { borrador: "outline", enviada: "secondary", pagada: "default" } as const;

export class FacturasPage extends ListView {
  static meta = {
    title: "Facturas",
    model: Factura,
    columns: [
      "numero",
      "cliente.nombre",
      "proyecto",
      {
        header: "Estado",
        sort: "estado",
        cell: ({ estado }) => <Badge variant={colores[estado as keyof typeof colores]}>{estado}</Badge>,
      },
      "total",
    ],
    search: ["numero", "cliente.nombre"],
    sort: "-creada",
  } satisfies ListMeta<typeof Factura>;

  link(factura: { id: number }) {
    return this.can("factura.update") ? `/facturas/${factura.id}` : undefined;
  }

  actions() {
    return this.can("factura.create") && <Button href="/facturas/nueva">Nueva factura</Button>;
  }

  render(c: Context) {
    return pagina(this, c, this.renderList(c));
  }
}

export class NuevaFacturaPage extends FormPage {
  static meta = {
    title: "Nueva factura",
    model: Factura,
    fields: ["numero", "cliente", "proyecto", "total", "creada"],
  } satisfies FormMeta<typeof Factura>;

  success() {
    return "/facturas";
  }
}

export class EditarFacturaPage extends FormPage {
  static meta = {
    title: "Editar factura",
    model: Factura,
    fields: ["numero", "cliente", "proyecto", "total", "estado", "creada"],
  } satisfies FormMeta<typeof Factura>;

  record(c: Context) {
    return Factura.get(Number(c.req.param("id")));
  }

  success() {
    return "/facturas";
  }
}
