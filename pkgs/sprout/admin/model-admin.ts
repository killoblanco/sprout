import type { Context } from "hono";
import type Auth from "../auth/auth";
import type { AuthUser } from "../auth/models";
import Form, { saveRecord } from "../forms/form";
import type { Row } from "../models";
import Query from "../models/query";
import { fieldsOf } from "../models/table";
import type { Text } from "../models/text";
import type { ColumnPath, FieldKey, FieldPath, FullRow, ModelClass, Sort } from "../models/types";
import type { Column } from "../ui";
import { metaOf } from "../views/meta";
import type { View } from "../views/view";

/** Use it with `satisfies AdminMeta<typeof Invoice>`, so TypeScript checks the names of the fields. */
export interface AdminMeta<M extends ModelClass<any> = ModelClass<any>> {
  model: M;
  /** Its name in the menu, such as "Facturas". By default, the `label` of the model. */
  title?: Text;
  /** What the list shows: fields, or `{ header, cell }`. By default, the first six fields. */
  columns?: readonly (FieldPath<M["prototype"]> | Column<FullRow<M["prototype"]>>)[];
  /** The texts to search in. By default, there is no search. */
  search?: readonly ColumnPath<M["prototype"]>[];
  /** The order of the list. By default, the latest first. */
  sort?: Sort<M["prototype"]>;
  /** What can be written in the form. By default, every field. */
  fields?: readonly FieldKey<M["prototype"]>[];
}

export type AdminAction = "view" | "create" | "update" | "delete";

const keys = ["model", "title", "columns", "search", "sort", "fields"];

/**
 * How a model is managed in the admin. Export it from `src/admin.tsx`, and Sprout finds it.
 * There is a new one per request, so its methods know who makes it: `this.user`, `this.can()`.
 */
export class ModelAdmin {
  static meta: Partial<AdminMeta<any>> = {};

  constructor(
    readonly view: View,
    protected readonly auth: Auth,
  ) {}

  get user(): Row<AuthUser> {
    return this.view.user!;
  }

  can(permission: string): boolean {
    return this.view.can(permission);
  }

  /** The records that this person can see, edit and delete. The others answer 404. */
  query(_c: Context): Query<any, any> {
    return new Query(this.model);
  }

  /** Creates the record, or changes the one it receives. */
  save(values: Record<string, unknown>, record: any, _c: Context): Promise<any> {
    return saveRecord(this.model, values, record);
  }

  delete(record: any, _c: Context): Promise<void> {
    return record.delete();
  }

  /** Something to know before deleting a record. */
  deleteWarning(_record: any): string | undefined | Promise<string | undefined> {
    return undefined;
  }

  /** More columns, for what needs its own query: it receives all the records of the page at once. */
  extraColumns(_rows: any[], _c: Context): Column<any>[] | Promise<Column<any>[]> {
    return [];
  }

  createForm(c: Context, _record?: any): Form | Promise<Form> {
    return new Form<any, any>(this.model, {
      fields: this.fields,
      save: (values, record) => this.save(values, record ?? null, c),
    });
  }

  protected get model(): ModelClass<any> {
    return adminMetaOf(this.constructor as typeof ModelAdmin).model!;
  }

  protected get fields(): readonly string[] {
    return (adminMetaOf(this.constructor as typeof ModelAdmin).fields as string[]) ?? [...fieldsOf(this.model).keys()];
  }
}

export const adminMetaOf = (admin: typeof ModelAdmin): Partial<AdminMeta<any>> => metaOf<any>(admin, keys);
