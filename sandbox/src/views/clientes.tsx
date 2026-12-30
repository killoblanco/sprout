import { type FormMeta, FormView } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { Cliente } from "../models";

export class NuevoClientePage extends FormView {
  static meta = {
    title: "Nuevo cliente",
    lang: "es",
    model: Cliente,
    fields: ["nombre", "nit"],
  } satisfies FormMeta<typeof Cliente>;

  success() {
    return "/facturas/nueva";
  }
}

export class EditarClientePage extends FormView {
  static meta = {
    title: "Editar cliente",
    lang: "es",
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
