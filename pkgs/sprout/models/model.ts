import { eq } from "drizzle-orm";
import { z } from "zod";
import { database } from "./database";
import Query, { type ListOptions } from "./query";
import { hydrate } from "./record";
import { columnKey, fieldsOf, tableOf, type AnyModel } from "./table";
import type { CreateInput, Filter, ModelClass, RelationKey, Row } from "./types";

const messageOf = (error: unknown): string =>
  error instanceof Error ? `${error.message}\n${messageOf(error.cause)}` : "";

/** The record can't be deleted because others reference it. Nothing was deleted. */
export class ProtectedError extends Error {}

/** Turns the constraints that only the database can check into readable errors. */
const writeError = (model: AnyModel, error: unknown) => {
  const message = messageOf(error);

  const column = message.match(/UNIQUE constraint failed: \w+\.(\w+)/)?.[1];
  if (column) {
    const [path = column] = Object.entries(tableOf(model)).find(([, c]) => c?.name === column) ?? [];
    return new z.ZodError([{ code: "custom", path: [path], message: "Already exists", params: { unique: true }, input: undefined }]);
  }
  if (message.includes("FOREIGN KEY constraint failed")) {
    return new Error(`${model.meta.table} references a record that doesn't exist`, { cause: error });
  }
  return error;
};

abstract class Model {
  declare readonly id: number;

  /** Records come from `create()`, `get()` and `list()`. */
  protected constructor() {}

  /** Zod schema of the values of a record, without its id. */
  static get schema(): z.ZodObject {
    const fields = [...fieldsOf(this as unknown as AnyModel)];
    return z.object(Object.fromEntries(fields.map(([name, f]) => [columnKey(name, f), f.validator()])));
  }

  static async create<T extends Model>(this: ModelClass<T>, input: CreateInput<T>): Promise<Row<T>> {
    const values = (this as unknown as typeof Model).schema.parse(input);
    const db = await database();
    try {
      const [row] = await db.insert(tableOf(this)).values(values).returning();
      return hydrate(this, row as any) as unknown as Row<T>;
    } catch (error) {
      throw writeError(this, error);
    }
  }

  static get<T extends Model>(this: ModelClass<T>, id: number): Promise<Row<T> | null> {
    return new Query(this).get(id);
  }

  static list<T extends Model>(this: ModelClass<T>, filter?: Filter<T>, options?: ListOptions<T>): Promise<Row<T>[]> {
    return new Query(this).list(filter, options);
  }

  static count<T extends Model>(this: ModelClass<T>, filter?: Filter<T>, options?: Pick<ListOptions<T>, "search">): Promise<number> {
    return new Query(this).count(filter, options);
  }

  /** Limits the records: `Factura.where({ estado: "pagada" }).get(1)`. */
  static where<T extends Model>(this: ModelClass<T>, filter: Filter<T>): Query<T> {
    return new Query(this).where(filter);
  }

  /** Loads relations together with the records: `Factura.with("cliente").get(1)`. */
  static with<T extends Model, K extends RelationKey<T>>(this: ModelClass<T>, ...relations: K[]): Query<T, K> {
    return new Query(this).with(...relations);
  }

  /** How the record is shown in lists, such as the options of a relation. */
  toString(): string {
    return `${(this.constructor as unknown as AnyModel).meta.table} #${this.id}`;
  }

  async save(): Promise<void> {
    const model = this.constructor as unknown as AnyModel & typeof Model;
    const values = model.schema.parse(this.columnValues());
    const table = tableOf(model);
    const db = await database();

    let rows: unknown[];
    try {
      rows = await db.update(table).set(values).where(eq(table.id!, this.id)).returning();
    } catch (error) {
      throw writeError(model, error);
    }
    if (rows.length === 0) throw new Error(`${model.meta.table} ${this.id} no longer exists`);
    Object.assign(this, values);
  }

  async delete(): Promise<void> {
    const model = this.constructor as unknown as AnyModel;
    const table = tableOf(model);
    const db = await database();
    try {
      await db.delete(table).where(eq(table.id!, this.id));
    } catch (error) {
      if (!messageOf(error).includes("FOREIGN KEY constraint failed")) throw error;
      throw new ProtectedError(`Can't delete ${model.meta.table} ${this.id}: other records reference it`, { cause: error });
    }
  }

  private columnValues() {
    const fields = [...fieldsOf(this.constructor as unknown as AnyModel)];
    const record = this as unknown as Record<string, unknown>;
    return Object.fromEntries(fields.map(([name, f]) => [columnKey(name, f), record[columnKey(name, f)]]));
  }
}

export default Model;
