import { and, asc, count, desc, eq, gt, gte, isNull, lt, lte, type SQL } from "drizzle-orm";
import { alias, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { database } from "./database";
import { BelongsToBase } from "./fields/belongs-to";
import type Field from "./fields/field";
import { ChoiceFieldBase, IntegerField, MoneyField, TextField } from "./fields/fields";
import type Model from "./model";
import { hydrate } from "./record";
import { folded, matches } from "./search";
import { columnKey, fieldsOf, tableOf, type AnyModel, type ModelTable } from "./table";
import type { ColumnPath, Filter, ModelClass, RelationKey, Row, Sort } from "./types";

export interface Search<T> {
  /** Every word has to be in some of the fields. Accents and capitals don't matter. */
  text: string;
  in: readonly ColumnPath<T>[];
}

export interface ListOptions<T> {
  /** A field, or a field of a relation: "total", "-total" from high to low, "cliente.nombre". By default, the id. */
  sort?: Sort<T>;
  limit?: number;
  offset?: number;
  search?: Search<T>;
}

/** What a name such as "numero" or "cliente.nombre" refers to. The id has no field. */
export interface Path {
  name: string;
  field?: Field<any>;
  /** The relation to go through. */
  relation?: string;
}

export const resolvePath = (model: AnyModel, path: string): Path => {
  const parts = path.split(".");
  const name = parts.pop()!;
  const [relation, ...others] = parts;

  let target = model;
  if (relation !== undefined) {
    const field = fieldsOf(model).get(relation);
    if (!(field instanceof BelongsToBase)) throw new Error(`${model.meta.table} has no relation "${relation}"`);
    target = field.related();
  }
  const field = fieldsOf(target).get(name);
  if (others.length > 0 || (!field && name !== "id")) throw new Error(`${model.meta.table} has no field "${path}"`);
  if (relation !== undefined && field instanceof BelongsToBase) throw new Error(`"${path}" goes through two relations`);
  return { name, field, relation };
};

/** Whether the database can sort by it. The text of a relation is written by its `toString()`. */
export const isSortable = ({ field }: Path) => !(field instanceof BelongsToBase) && !field?.multiple && !field?.secret;

const hasText = ({ field }: Path) =>
  field instanceof TextField.base ||
  field instanceof ChoiceFieldBase ||
  (field instanceof IntegerField.base && !(field instanceof MoneyField.base));

export const isSearchable = (path: Path) => hasText(path) && !path.field?.secret;

const comparisons = { lt, lte, gt, gte };

const conditions = (table: ModelTable, model: AnyModel, filter: object) =>
  Object.entries(filter).flatMap(([key, value]): SQL[] => {
    const column = Object.hasOwn(table, key) ? table[key] : undefined;
    if (!column) throw new Error(`${model.meta.table} has no column "${key}"`);
    // Ignoring it would return every record.
    if (value === undefined) throw new Error(`Filter "${key}" of ${model.meta.table} is undefined`);
    if (value === null) return [isNull(column)];
    // A range such as `{ gte: 1 }`. Dates and lists are values.
    if (Object.getPrototypeOf(value) !== Object.prototype) return [eq(column, value)];
    const ranges = Object.entries(value);
    if (ranges.length === 0) throw new Error(`Filter "${key}" of ${model.meta.table} is empty`);
    return ranges.map(([name, limit]) => {
      if (!Object.hasOwn(comparisons, name)) throw new Error(`Filter "${key}" of ${model.meta.table} has no "${name}"`);
      if (limit === undefined || limit === null) throw new Error(`Filter "${key}.${name}" of ${model.meta.table} has no value`);
      return comparisons[name as keyof typeof comparisons](column, limit);
    });
  });

/** What to ask for. It is never modified: `where()` and `with()` return another one. */
class Query<T extends Model, Loaded extends PropertyKey = never> {
  constructor(
    private readonly model: ModelClass<T>,
    private readonly relations: readonly string[] = [],
    private readonly filters: readonly object[] = [],
  ) {}

  /** Loads relations together with the records. */
  with<K extends RelationKey<T>>(...relations: K[]): Query<T, Loaded | K> {
    return new Query<T, Loaded | K>(this.model, [...new Set([...this.relations, ...(relations as string[])])], this.filters);
  }

  /** Only the records with these values. The filters add up, so what one leaves out can't come back. */
  where(filter: Filter<T>): Query<T, Loaded> {
    return new Query<T, Loaded>(this.model, this.relations, [...this.filters, filter]);
  }

  async get(id: number): Promise<Row<T, Loaded> | null> {
    // It often comes from a URL.
    if (!Number.isSafeInteger(id)) return null;
    const [record] = await this.where({ id } as Filter<T>).list({}, { limit: 1 });
    return record ?? null;
  }

  async list(filter: Filter<T> = {}, { sort, limit, offset, search }: ListOptions<T> = {}): Promise<Row<T, Loaded>[]> {
    const { model } = this;
    const { table, related, column, where } = this.prepare(filter, search);
    const order: SQL[] = [];
    if (sort !== undefined) {
      const direction = sort.startsWith("-") ? desc : asc;
      const name = sort.replace(/^-/, "");
      const path = resolvePath(model, name);
      if (!isSortable(path)) throw new Error(`${model.meta.table} can't be sorted by "${name}"`);
      const target = column(path);
      order.push(direction(path.field instanceof TextField.base ? folded(target) : target));
    }
    // The last one, so two records with the same value are always in the same order.
    order.push(sort?.startsWith("-") ? desc(table.id!) : asc(table.id!));

    const joins = related();
    const loaded = joins.filter(({ name }) => this.relations.includes(name));
    const selection = { "": table, ...Object.fromEntries(loaded.map((r) => [r.name, r.table])) };
    // The joins depend on the relations asked for, so Drizzle can't type them.
    let query: any = (await database()).select(selection as any).from(table).$dynamic();
    for (const r of joins) query = query.leftJoin(r.table, eq(table[`${r.name}Id`]!, r.table.id!));
    query = query.where(where).orderBy(...order);
    // SQLite doesn't accept an offset without a limit.
    if (limit !== undefined || offset !== undefined) query = query.limit(limit ?? -1).offset(offset ?? 0);

    const rows: Record<string, Record<string, unknown> | null>[] = await query;
    return rows.map((row) => {
      const records = loaded.map((r) => {
        const values = row[r.name];
        return [r.name, values ? hydrate(r.model, values) : null] as const;
      });
      return hydrate(model, row[""]!, Object.fromEntries(records)) as unknown as Row<T, Loaded>;
    });
  }

  async count(filter: Filter<T> = {}, { search }: Pick<ListOptions<T>, "search"> = {}): Promise<number> {
    const { table, related, where } = new Query(this.model, [], this.filters).prepare(filter, search);
    let query: any = (await database()).select({ total: count() }).from(table).$dynamic();
    for (const r of related()) query = query.leftJoin(r.table, eq(table[`${r.name}Id`]!, r.table.id!));
    const [{ total }] = await query.where(where);
    return total;
  }

  /** What `list()` and `count()` share, so both talk about the same records. */
  private prepare(filter: object, search?: Search<T>) {
    const { model } = this;
    const table = tableOf(model);
    const joins = new Map<string, { name: string; model: AnyModel; table: ModelTable }>();

    const join = (name: string) => {
      const known = joins.get(name);
      if (known) return known;
      const field = fieldsOf(model).get(name);
      if (!(field instanceof BelongsToBase)) throw new Error(`${model.meta.table} has no relation "${name}"`);
      const joined = { name, model: field.related(), table: alias(tableOf(field.related()), name) as ModelTable };
      joins.set(name, joined);
      return joined;
    };
    for (const name of this.relations) join(name);

    const column = ({ name, field, relation }: Path): AnySQLiteColumn =>
      (relation === undefined ? table : join(relation).table)[field ? columnKey(name, field) : name]!;

    const filters = [...this.filters, filter].flatMap((values) => conditions(table, model, values));
    if (search?.text.trim()) {
      const columns = search.in.map((name) => {
        const path = resolvePath(model, name);
        if (!isSearchable(path)) throw new Error(`${model.meta.table} can't be searched by "${name}"`);
        return column(path);
      });
      if (columns.length === 0) throw new Error(`Say in which fields of ${model.meta.table} to search`);
      filters.push(...matches(columns, search.text));
    }
    return { table, column, where: and(...filters), related: () => [...joins.values()] };
  }
}

export default Query;
