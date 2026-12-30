import { Form } from "@kevolution/sprout/forms";
import { FormView } from "@kevolution/sprout/views";
import type { Context } from "hono";
import { Cliente } from "../models";

export class NuevoClientePage extends FormView {
  title = "Nuevo cliente";
  lang = "es";
  form = new Form(Cliente, { fields: ["nombre", "nit"] });

  success() {
    return "/facturas/nueva";
  }
}

export class EditarClientePage extends FormView {
  title = "Editar cliente";
  lang = "es";
  form = new Form(Cliente, { fields: ["nombre", "nit"] });

  record(c: Context) {
    return Cliente.get(Number(c.req.param("id")));
  }

  success() {
    return "/facturas";
  }
}
