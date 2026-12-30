import type { AnyModel } from "../models/table";
import { authMessages } from "./messages";

export const actions = ["view", "create", "update", "delete"] as const;

export interface Permission {
  /** `invoice.view` */
  name: string;
  model: AnyModel;
  label: (lang: string) => string;
}

/** The permissions that exist: four per model, plus the ones in its meta. */
export const permissionsOf = (models: AnyModel[]): Map<string, Permission> => {
  const permissions = models.flatMap((model): Permission[] => {
    const { table, permissions: own = {} } = model.meta;
    const wrong = Object.keys(own).find((name) => !/^\w+$/.test(name) || (actions as readonly string[]).includes(name));
    if (wrong) throw new Error(`"${wrong}" can't be the name of a permission of ${table}`);

    return [
      ...actions.map((action) => ({ name: `${table}.${action}`, model, label: (lang: string) => authMessages(lang)[action] })),
      ...Object.entries(own).map(([name, label]) => ({ name: `${table}.${name}`, model, label: () => label })),
    ];
  });
  return new Map(permissions.map((permission) => [permission.name, permission]));
};
