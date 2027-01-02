import { labelOf } from "../forms/form";
import { BelongsToBase } from "../models/fields/belongs-to";
import type { Locale } from "../models/fields/field";
import { DateTimeField, IntegerField } from "../models/fields/fields";
import { isSortable, resolvePath } from "../models/query";
import { fieldsOf, type AnyModel } from "../models/table";
import { textIn } from "../models/text";
import type { Column } from "../ui";

const headerOf = (model: AnyModel, name: string, lang: string) => {
  const label = fieldsOf(model).get(name)?.options.label ?? (name === "id" ? "ID" : labelOf(name));
  return textIn(label, lang);
};

/** The value of "numero" or "cliente.nombre" in a record. The relation has to be loaded. */
export const valueOf = (model: AnyModel, path: string, record: any): unknown => {
  const { name, relation } = resolvePath(model, path);
  return (relation === undefined ? record : record[relation])?.[name] ?? null;
};

/** The column of a table that shows a field, written as its type says. */
export const columnOf = (model: AnyModel, path: string, locale: Locale): Column<any> => {
  const resolved = resolvePath(model, path);
  const { name, field, relation } = resolved;
  if (field?.secret) throw new Error(`"${path}" of ${model.meta.table} is secret, so it can't be a column`);

  const parent = relation === undefined ? undefined : fieldsOf(model).get(relation);
  const target = parent instanceof BelongsToBase ? parent.related() : model;
  const own = headerOf(target, name, locale.lang);
  return {
    header: relation === undefined ? own : `${headerOf(model, relation, locale.lang)} · ${own}`,
    sort: isSortable(resolved) ? path : undefined,
    numeric: field instanceof IntegerField.base,
    cell: (record) => {
      const value = valueOf(model, path, record);
      if (value === null) return "—";
      if (!field || field instanceof BelongsToBase) return String(value);
      const text = field.display(value, locale);
      return field instanceof DateTimeField.base ? <span class="whitespace-nowrap">{text}</span> : text;
    },
  };
};
