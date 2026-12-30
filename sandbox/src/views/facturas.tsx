import { View } from "@kevolution/sprout/views";
import { Factura } from "../models";

const pesos = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 2 });

export class FacturasPage extends View {
  title = "Facturas";
  lang = "es";

  async render() {
    const facturas = await Factura.with("cliente", "proyecto").list();

    return (
      <>
        <h1>Facturas</h1>
        {facturas.length !== 0 ? (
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
                  <td>{factura.numero}</td>
                  <td>{factura.cliente.nombre}</td>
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
