import { index, integer, sqliteTable, type AnySQLiteColumn, type SQLiteTable } from "drizzle-orm/sqlite-core";
import { BelongsToBase } from "./fields/belongs-to";
import Field from "./fields/field";
import type Model from "./model";
import type { ModelClass } from "./types";

export type AnyModel = ModelClass<Model>;
export type ModelTable = SQLiteTable & Record<string, AnySQLiteColumn>;

const fieldsCache = new WeakMap<AnyModel, Map<string, Field>>();
const tablesCache = new WeakMap<AnyModel, ModelTable>();

const snakeCase = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** The fields of a model by property name. Relations keep theirs: `cliente`, not `clienteId`. */
export const fieldsOf = (model: AnyModel): Map<string, Field> => {
  const cached = fieldsCache.get(model);
  if (cached) return cached;

  // The only place that runs the class initializers: records are created without them.
  const definition = new (model as unknown as new () => object)();
  const fields = new Map(
    Object.entries(definition).filter((entry): entry is [string, Field] => entry[1] instanceof Field),
  );
  if (fields.has("id")) throw new Error(`${model.meta.table}: "id" is automatic, don't declare it`);

  fieldsCache.set(model, fields);
  return fields;
};

/** Name of the property that stores the value of a field. */
export const columnKey = (name: string, field: Field) => (field instanceof BelongsToBase ? `${name}Id` : name);

export const tableOf = (model: AnyModel): ModelTable => {
  const cached = tablesCache.get(model);
  if (cached) return cached;
  if (!Object.hasOwn(model, "meta")) throw new Error("Every model must declare its own `static meta` with a table");

  const columns: Record<string, any> = { id: integer("id").primaryKey({ autoIncrement: true }) };
  const relations: string[] = [];

  for (const [name, field] of fieldsOf(model)) {
    const key = columnKey(name, field);
    const { null: nullable, unique, default: value } = field.options;

    let column: any = field.column(snakeCase(key));
    if (!nullable) column = column.notNull();
    if (unique) column = column.unique();
    if (value !== undefined && typeof value !== "function") column = column.default(value);
    if (field instanceof BelongsToBase) {
      // Never ON DELETE CASCADE: D1 would delete the children when a migration recreates the parent.
      column = column.references((): AnySQLiteColumn => tableOf(field.related()).id!);
      if (!unique) relations.push(key);
    }
    columns[key] = column;
  }

  const table = sqliteTable(model.meta.table, columns, (t: any) =>
    relations.map((key) => index(`${model.meta.table}_${snakeCase(key)}_idx`).on(t[key])),
  ) as unknown as ModelTable;

  tablesCache.set(model, table);
  return table;
};
