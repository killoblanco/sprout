import { BelongsToBase } from "./fields/belongs-to";
import type Model from "./model";
import { fieldsOf, type AnyModel } from "./table";

/** Creates a record from its column values, without running the class initializers. */
export const hydrate = (
  model: AnyModel,
  values: Record<string, unknown>,
  relations: Record<string, Model | null> = {},
): Model => {
  const record = Object.assign(Object.create(model.prototype), values);

  for (const [name, field] of fieldsOf(model)) {
    if (!(field instanceof BelongsToBase)) continue;

    let related = relations[name];
    Object.defineProperty(record, name, {
      enumerable: related !== undefined,
      get() {
        // Also covers a relation loaded before changing its id.
        if (related === undefined || (related?.id ?? null) !== record[`${name}Id`]) {
          throw new Error(`"${name}" is not loaded. Ask for it: .with("${name}")`);
        }
        return related;
      },
      set(value: Model | null) {
        related = value;
        record[`${name}Id`] = value?.id ?? null;
      },
    });
  }

  return record;
};
