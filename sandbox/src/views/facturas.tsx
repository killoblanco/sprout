import { Badge, Button, DataTable } from "@kevolution/sprout/ui";
import { type FormMeta, View } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { Factura } from "../models";
import { FormPage, pagina } from "./layout";

const pesos = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 2 });
const colores = { borrador: "outline", enviada: "secondary", pagada: "default" } as const;
const enlace = "font-medium underline-offset-4 hover:underline";

export class FacturasPage extends View {
  static meta = { title: "Facturas", requires: "factura.view" };

  async render(c: Context) {
    const facturas = await Factura.with("cliente", "proyecto").list();

    return pagina(
      this,
      c,
      <>
        <div class="flex flex-wrap items-center justify-between gap-4">
          <h1 class="text-2xl font-semibold">Facturas</h1>
          {this.can("factura.create") && <Button href="/facturas/nueva">Nueva factura</Button>}
        </div>
        <DataTable
          rows={facturas}
          empty="Todavía no hay facturas."
          columns={[
            {
              header: "Número",
              cell: (factura) => (
                <a href={`/facturas/${factura.id}`} class={enlace} translate="no">
                  {factura.numero}
                </a>
              ),
            },
            {
              header: "Cliente",
              cell: ({ cliente }) => (
                <a href={`/clientes/${cliente.id}`} class={enlace}>
                  {cliente.nombre}
                </a>
              ),
            },
            { header: "Proyecto", cell: (factura) => factura.proyecto?.nombre ?? "—" },
            {
              header: "Estado",
              cell: ({ estado }) => <Badge variant={colores[estado as keyof typeof colores]}>{estado}</Badge>,
            },
            { header: "Total", numeric: true, cell: (factura) => pesos.format(factura.total / 100) },
          ]}
        />
      </>,
    );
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
