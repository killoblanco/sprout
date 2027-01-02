import type { defaulted } from "./fields/field";
import type Model from "./model";
import type { Text } from "./text";

export interface ModelMeta {
  /** Explicit because minifiers rename classes. */
  table: string;
  /** Name shown to people. */
  label?: Text;
  /** Permissions besides view, create, update and delete: `{ approve: "Approve invoices" }`. */
  permissions?: Record<string, string>;
}

/** A concrete model. */
export type ModelClass<T extends Model> = { prototype: T; meta: ModelMeta };

type Same<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2 ? true : false;

/** Getters and methods are not columns: only writable properties are. */
type WritableKey<T> = {
  [K in keyof T]-?: Same<Pick<T, K>, { -readonly [P in K]: T[P] }> extends true
    ? T[K] extends (...args: any[]) => unknown
      ? never
      : K
    : never;
}[keyof T];

/** The names of the fields of a model, relations included. */
export type FieldKey<T> = WritableKey<T>;

export type RelationKey<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends Model ? K : never;
}[keyof T];

type RelationIds<T> = {
  [K in RelationKey<T> as `${K & string}Id`]: null extends T[K] ? number | null : number;
};

type Columns<T> = { [K in Exclude<WritableKey<T>, RelationKey<T>>]: T[K] } & RelationIds<T>;

type OptionalKey<V> = {
  [K in keyof V]-?: null extends V[K] ? K : typeof defaulted extends keyof V[K] ? K : never;
}[keyof V];

/** What `create()` needs: nullable fields and fields with a default can be omitted. */
export type CreateInput<T> = Omit<Columns<T>, OptionalKey<Columns<T>>> &
  Partial<Pick<Columns<T>, OptionalKey<Columns<T>>>>;

/** A value to compare with. The records without a value are left out. */
export type Range<V> = Partial<Record<"lt" | "lte" | "gt" | "gte", NonNullable<V>>>;

/** `{ estado: "pagada" }`, or `{ total: { gte: 1000 } }` for numbers, dates and texts. */
export type Filter<T> = Partial<Ranged<{ id: number } & Columns<T>>>;

type Ranged<C> = { [K in keyof C]: NonNullable<C[K]> extends number | string | Date ? C[K] | Range<C[K]> : C[K] };

type IsAny<T> = 0 extends 1 & T ? true : false;

type RelatedPath<T> = {
  [K in RelationKey<T> & string]: `${K}.${Exclude<FieldKey<NonNullable<T[K]>>, RelationKey<NonNullable<T[K]>>> & string}`;
}[RelationKey<T> & string];

/** A field, or a field of a relation: `cliente.nombre`. */
export type FieldPath<T> = IsAny<T> extends true ? string : "id" | (FieldKey<T> & string) | RelatedPath<T>;

/** The ones that the database can sort and search: not a whole relation, whose text is written by its `toString()`. */
export type ColumnPath<T> = IsAny<T> extends true ? string : Exclude<FieldPath<T>, RelationKey<T>>;

/** A record with every relation loaded. */
export type FullRow<T> = IsAny<T> extends true ? any : Row<T, RelationKey<T>>;

/** From low to high, or from high to low with `-`. */
export type Sort<T> = ColumnPath<T> | `-${ColumnPath<T>}`;

/** A stored record. Only the relations in `Loaded` can be read. */
export type Row<T, Loaded extends PropertyKey = never> = Omit<T, Exclude<RelationKey<T>, Loaded>> &
  RelationIds<T>;
