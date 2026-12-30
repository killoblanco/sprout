import type { FormMeta } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { Cliente } from "../models";
import { FormPage } from "./layout";

export class NuevoClientePage extends FormPage {
  static meta = {
    title: "Nuevo cliente",
    model: Cliente,
    fields: ["nombre", "nit"],
  } satisfies FormMeta<typeof Cliente>;

  success() {
    return "/facturas/nueva";
  }
}

export class EditarClientePage extends FormPage {
  static meta = {
    title: "Editar cliente",
    model: Cliente,
    fields: ["nombre", "nit"],
  } satisfies FormMeta<typeof Cliente>;

  record(c: Context) {
    return Cliente.get(Number(c.req.param("id")));
  }

  success() {
    return "/facturas";
  }
}
