import type { ColumnPath, FieldKey, FieldPath, FullRow, ModelClass, Sort } from "../models/types";
import type { Column } from "../ui";

export interface ViewMeta {
  title?: string;
  lang?: string;
  /**
   * What is needed to see it: a permission such as "invoice.view", "login", "superuser" or "public".
   * By default a view is public, and a form asks for the permission to create or update its model.
   */
  requires?: string;
  /** Whose stylesheet it uses: the `ui.css` of the app, which is the default, or the one of Sprout with `ui.theme`. */
  styles?: "app" | "sprout";
}

/** Use it with `satisfies FormMeta<typeof Invoice>`, so TypeScript checks the names of the fields. */
export interface FormMeta<M extends ModelClass<any> = ModelClass<any>> extends ViewMeta {
  model: M;
  /** The fields that people can fill in. Anything else they send is ignored. */
  fields: readonly FieldKey<M["prototype"]>[];
}

/** Use it with `satisfies ListMeta<typeof Invoice>`, so TypeScript checks the names of the fields. */
export interface ListMeta<M extends ModelClass<any> = ModelClass<any>> extends ViewMeta {
  model: M;
  /**
   * Fields such as "numero", "cliente" or "cliente.nombre", or `{ header, cell }` to show something else.
   * These are not in the JSON.
   */
  columns: readonly (FieldPath<M["prototype"]> | Column<FullRow<M["prototype"]>>)[];
  /** The texts to search in. Without them there is no search. */
  search?: readonly ColumnPath<M["prototype"]>[];
  /** The order until the person chooses another one. */
  sort?: Sort<M["prototype"]>;
}

/** Use it with `satisfies DeleteMeta<typeof Invoice>`. */
export interface DeleteMeta<M extends ModelClass<any> = ModelClass<any>> extends ViewMeta {
  model: M;
}

const viewKeys = ["title", "lang", "requires", "styles", "model", "fields", "columns", "search", "sort"];

/**
 * The meta of a view plus the ones of the views it extends, so a view can't lose by accident
 * what its base declares.
 */
export const metaOf = <M extends ViewMeta>(view: { name: string; meta: M }, known: readonly string[] = viewKeys): M => {
  const metas: object[] = [];
  for (let current: any = view; current?.meta; current = Object.getPrototypeOf(current)) {
    if (Object.hasOwn(current, "meta")) metas.unshift(current.meta);
  }
  const meta = Object.assign({}, ...metas) as M;

  // TypeScript lets some misspelled keys through.
  const unknown = Object.keys(meta).find((key) => !known.includes(key));
  if (unknown) throw new Error(`"${unknown}" is not a valid key in the meta of ${view.name}`);
  if (meta.requires !== undefined && !/^(public|login|superuser|\w+\.\w+)$/.test(meta.requires)) {
    throw new Error(`${view.name} requires "${meta.requires}", which is not a permission, "login", "superuser" or "public"`);
  }
  if (meta.styles !== undefined && !["app", "sprout"].includes(meta.styles)) {
    throw new Error(`The styles of ${view.name} are "${meta.styles}", which is not "app" or "sprout"`);
  }
  return meta;
};
