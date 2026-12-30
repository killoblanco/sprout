import { AuthUser } from "../auth";
import { Model } from "../models";
import {
  BelongsTo,
  BooleanField,
  ChoiceField,
  DateTimeField,
  field,
  IntegerField,
  MoneyField,
  TextField,
} from "../models/fields";

const NitField = field(
  class NitField extends TextField.base {
    override schema() {
      return super.schema().regex(/^\d{9}-\d$/, "NIT inválido");
    }
  },
);

export class Cliente extends Model {
  static meta = { table: "cliente" };

  nombre = new TextField({ min: 1, max: 20 });
  nit = new NitField({ unique: true });
  nota = new TextField({ null: true });
  ultimaFactura = new BelongsTo(() => Factura, { null: true });
}

export class Factura extends Model {
  static meta = { table: "factura", permissions: { aprobar: "Aprobar" } };

  numero = new TextField({ max: 5 });
  total = new MoneyField({ min: 0 });
  cuotas = new IntegerField({ default: 1 });
  estado = new ChoiceField(["borrador", "pagada"], { default: "borrador" });
  activa = new BooleanField({ default: true });
  creada = new DateTimeField({ default: () => new Date() });
  cliente = new BelongsTo(() => Cliente);

  get titulo() {
    return `${this.numero} de ${this.cliente.nombre}`;
  }
}

export class User extends AuthUser {
  static meta = { table: "user" };
}
