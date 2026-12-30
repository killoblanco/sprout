import { type FormMeta, FormView, View } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { Factura } from "../models";

const pesos = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 2 });

export class FacturasPage extends View {
  static meta = { title: "Facturas", requires: "factura.view" };

  async render() {
    const facturas = await Factura.with("cliente", "proyecto").list();

    return (
      <>
        <h1>Facturas</h1>
        <p>
          {this.can("factura.create") && <a href="/facturas/nueva">Nueva factura</a>}{" "}
          {this.can("cliente.create") && <a href="/clientes/nuevo">Nuevo cliente</a>}
        </p>
        {facturas.length === 0 ? (
          <p>Todavía no hay facturas.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Número</th>
                <th>Cliente</th>
                <th>Proyecto</th>
                <th>Estado</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {facturas.map((factura) => (
                <tr>
                  <td>
                    <a href={`/facturas/${factura.id}`}>{factura.numero}</a>
                  </td>
                  <td>
                    <a href={`/clientes/${factura.cliente.id}`}>{factura.cliente.nombre}</a>
                  </td>
                  <td>{factura.proyecto?.nombre ?? "—"}</td>
                  <td>{factura.estado}</td>
                  <td>{pesos.format(factura.total / 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </>
    );
  }
}

export class NuevaFacturaPage extends FormView {
  static meta = {
    title: "Nueva factura",
    model: Factura,
    fields: ["numero", "cliente", "proyecto", "total", "creada"],
  } satisfies FormMeta<typeof Factura>;

  success() {
    return "/facturas";
  }
}

export class EditarFacturaPage extends FormView {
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
