import { type AdminMeta, ModelAdmin } from "@kevolution/sprout/admin";
import { Cliente, Factura, Proyecto } from "./models";

export class FacturaAdmin extends ModelAdmin {
  static meta = {
    model: Factura,
    title: "Facturas",
    columns: ["numero", "cliente.nombre", "estado", "creada", "total"],
    search: ["numero", "cliente.nombre"],
    sort: "-creada",
  } satisfies AdminMeta<typeof Factura>;
}

export class ClienteAdmin extends ModelAdmin {
  static meta = {
    model: Cliente,
    title: "Clientes",
    search: ["nombre", "nit"],
    sort: "nombre",
  } satisfies AdminMeta<typeof Cliente>;
}

export class ProyectoAdmin extends ModelAdmin {
  static meta = { model: Proyecto, title: "Proyectos" } satisfies AdminMeta<typeof Proyecto>;
}
