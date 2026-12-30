import type { defaulted } from "./fields/field";
import type Model from "./model";

export interface ModelMeta {
  /** Explicit because minifiers rename classes. */
  table: string;
  /** Name shown to people. */
  label?: string;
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

export type Filter<T> = Partial<{ id: number } & Columns<T>>;

/** A stored record. Only the relations in `Loaded` can be read. */
export type Row<T, Loaded extends PropertyKey = never> = Omit<T, Exclude<RelationKey<T>, Loaded>> &
  RelationIds<T>;
