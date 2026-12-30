import { and, asc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { database } from "./database";
import { BelongsToBase } from "./fields/belongs-to";
import type Model from "./model";
import { hydrate } from "./record";
import { fieldsOf, tableOf, type AnyModel, type ModelTable } from "./table";
import type { Filter, ModelClass, Row } from "./types";

const conditions = (table: ModelTable, model: AnyModel, filter: object) =>
  Object.entries(filter).map(([key, value]) => {
    const column = Object.hasOwn(table, key) ? table[key] : undefined;
    if (!column) throw new Error(`${model.meta.table} has no column "${key}"`);
    // Ignoring it would return every record.
    if (value === undefined) throw new Error(`Filter "${key}" of ${model.meta.table} is undefined`);
    return value === null ? isNull(column) : eq(column, value);
  });

class Query<T extends Model, Loaded extends PropertyKey = never> {
  constructor(
    private readonly model: ModelClass<T>,
    private readonly relations: readonly string[] = [],
  ) {}

  async get(id: number): Promise<Row<T, Loaded> | null> {
    const [record] = await this.select({ id });
    return record ?? null;
  }

  async list(filter: Filter<T> = {}): Promise<Row<T, Loaded>[]> {
    return this.select(filter);
  }

  private async select(filter: object): Promise<Row<T, Loaded>[]> {
    const { model } = this;
    const table = tableOf(model);
    const where = and(...conditions(table, model, filter));

    const related = this.relations.map((name) => {
      const field = fieldsOf(model).get(name);
      if (!(field instanceof BelongsToBase)) throw new Error(`${model.meta.table} has no relation "${name}"`);
      return { name, model: field.related(), table: alias(tableOf(field.related()), name) as ModelTable };
    });

    const selection = { "": table, ...Object.fromEntries(related.map((r) => [r.name, r.table])) };
    // The joins depend on the relations asked for, so Drizzle can't type them.
    let query: any = (await database()).select(selection as any).from(table).$dynamic();
    for (const r of related) query = query.leftJoin(r.table, eq(table[`${r.name}Id`]!, r.table.id!));

    const rows: Record<string, Record<string, unknown> | null>[] = await query.where(where).orderBy(asc(table.id!));
    return rows.map((row) => {
      const loaded = related.map((r) => {
        const values = row[r.name];
        return [r.name, values ? hydrate(r.model, values) : null] as const;
      });
      return hydrate(model, row[""]!, Object.fromEntries(loaded)) as unknown as Row<T, Loaded>;
    });
  }
}

export default Query;
