import type { SQLiteColumnBuilder } from "drizzle-orm/sqlite-core";
import type { z } from "zod";

export interface FieldOptions<T> {
  null?: boolean;
  unique?: boolean;
  default?: T | (() => T);
}

/** Marks, only in types, the values that can be omitted when creating a record. */
export declare const defaulted: unique symbol;
export type Defaulted<T> = T & { readonly [defaulted]?: true };

abstract class Field<T = unknown> {
  constructor(readonly options: FieldOptions<T> = {}) {}

  /** Zod schema of a non-null value. Override it to add rules. */
  abstract schema(): z.ZodType<T>;

  /** Drizzle column, without constraints. */
  abstract column(name: string): SQLiteColumnBuilder;

  /** `schema()` plus the `null` and `default` options. */
  validator(): z.ZodType {
    const { null: nullable, default: value } = this.options;
    const schema: z.ZodType = nullable ? this.schema().nullable() : this.schema();

    if (value !== undefined) return schema.default(value);
    return nullable ? schema.default(null) : schema;
  }
}

type AnyFieldClass = abstract new (...args: any[]) => Field<any>;
type ValueOf<C> = C extends abstract new (...args: any[]) => Field<infer T> ? T : never;
type OptionsOf<C> = C extends abstract new (options?: infer O) => unknown ? NonNullable<O> : never;

export interface PublicField<C extends AnyFieldClass> {
  new (options: OptionsOf<C> & { null: true }): ValueOf<C> | null;
  new (options: OptionsOf<C> & { default: ValueOf<C> | (() => ValueOf<C>) }): Defaulted<ValueOf<C>>;
  new (options?: OptionsOf<C>): ValueOf<C>;
  /** The real class, to extend it. */
  base: C;
}

/** Makes `new XField()` have the type of its value, so models read as plain objects. */
export const field = <C extends new (options?: any) => Field<any>>(fieldClass: C) =>
  Object.assign(fieldClass, { base: fieldClass }) as unknown as PublicField<C>;

export default Field;
