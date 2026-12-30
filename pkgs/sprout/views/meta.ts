import type { FieldKey, ModelClass } from "../models/types";

export interface ViewMeta {
  title?: string;
  lang?: string;
}

/** Use it with `satisfies FormMeta<typeof Invoice>`, so TypeScript checks the names of the fields. */
export interface FormMeta<M extends ModelClass<any> = ModelClass<any>> extends ViewMeta {
  model: M;
  /** The fields that people can fill in. Anything else they send is ignored. */
  fields: readonly FieldKey<M["prototype"]>[];
}

const known = new Set(["title", "lang", "model", "fields"]);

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
  return meta;
};
