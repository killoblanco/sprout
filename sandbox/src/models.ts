import { AuthUser } from "@kevolution/sprout/auth";
import { Model } from "@kevolution/sprout/models";
import { BelongsTo, ChoiceField, DateTimeField, field, MoneyField, TextField } from "@kevolution/sprout/models/fields";

const NitField = field(
  class NitField extends TextField.base {
    schema() {
      return super.schema().regex(/^\d{9}-\d$/, "NIT inválido");
    }
  },
);

export class User extends AuthUser {
  static meta = { table: "user", label: "Usuario" };
}

export class Cliente extends Model {
  static meta = { table: "cliente", label: "Cliente" };

  nombre = new TextField({ min: 1, max: 80 });
  nit = new NitField({ unique: true, label: "NIT", help: "Con dígito de verificación: 900123456-7" });

  toString() {
    return this.nombre;
  }
}

export class Proyecto extends Model {
  static meta = { table: "proyecto", label: "Proyecto" };

  nombre = new TextField({ min: 1, max: 80 });
  cliente = new BelongsTo(() => Cliente);

  toString() {
    return this.nombre;
  }
}

export class Factura extends Model {
  static meta = { table: "factura", label: "Factura" };

  numero = new TextField({ max: 20, unique: true, label: "Número" });
  total = new MoneyField({ min: 0 });
  estado = new ChoiceField(["borrador", "enviada", "pagada"], { default: "borrador" });
  creada = new DateTimeField({ default: () => new Date() });
  cliente = new BelongsTo(() => Cliente);
  proyecto = new BelongsTo(() => Proyecto, { null: true });

  toString() {
    return this.numero;
  }
}
