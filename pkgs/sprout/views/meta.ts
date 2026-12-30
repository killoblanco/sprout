import type { FieldKey, ModelClass } from "../models/types";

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

const known = new Set(["title", "lang", "requires", "styles", "model", "fields"]);

/**
 * The meta of a view plus the ones of the views it extends, so a view can't lose by accident
 * what its base declares.
 */
export const metaOf = <M extends ViewMeta>(view: { name: string; meta: M }): M => {
  const metas: object[] = [];
  for (let current: any = view; current?.meta; current = Object.getPrototypeOf(current)) {
    if (Object.hasOwn(current, "meta")) metas.unshift(current.meta);
  }
  const meta = Object.assign({}, ...metas) as M;

  // TypeScript lets some misspelled keys through.
  const unknown = Object.keys(meta).find((key) => !known.has(key));
  if (unknown) throw new Error(`"${unknown}" is not a valid key in the meta of ${view.name}`);
  if (meta.requires !== undefined && !/^(public|login|superuser|\w+\.\w+)$/.test(meta.requires)) {
    throw new Error(`${view.name} requires "${meta.requires}", which is not a permission, "login", "superuser" or "public"`);
  }
  if (meta.styles !== undefined && !["app", "sprout"].includes(meta.styles)) {
    throw new Error(`The styles of ${view.name} are "${meta.styles}", which is not "app" or "sprout"`);
  }
  return meta;
};
