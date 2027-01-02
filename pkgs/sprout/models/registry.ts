import { BelongsToBase } from "./fields/belongs-to";
import Model from "./model";
import { fieldsOf, type AnyModel } from "./table";

/** The models exported by a module, plus the ones they reference. */
export const modelsIn = (module: Record<string, unknown>): AnyModel[] => {
  const found = new Map<string, AnyModel>();

  const add = (model: AnyModel) => {
    const { table } = model.meta;
    const known = found.get(table);
    if (known === model) return;
    if (known) throw new Error(`Two models use the table "${table}"`);
    found.set(table, model);
    for (const field of fieldsOf(model).values()) if (field instanceof BelongsToBase) add(field.related());
  };

  for (const value of Object.values(module)) {
    // Models without their own meta are bases for other models.
    if (typeof value === "function" && value.prototype instanceof Model && Object.hasOwn(value, "meta")) {
      add(value as unknown as AnyModel);
    }
  }
  return [...found.values()];
};
