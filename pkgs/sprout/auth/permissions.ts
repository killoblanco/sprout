import { labelOf } from "../forms/form";
import type { AnyModel } from "../models/table";
import { textIn } from "../models/text";
import { authMessages } from "./messages";

export const actions = ["view", "create", "update", "delete"] as const;

export interface Permission {
  /** `invoice.view` */
  name: string;
  /** The model it belongs to, for people. */
  group: (lang: string) => string;
  label: (lang: string) => string;
}

/** Entering the admin. Apart from the ones of the models, because an app can show some records to people who must not see all of them. */
export const adminAccess = "admin.access";

/** The permissions that exist: the one of the admin, and four per model, plus the ones in its meta. */
export const permissionsOf = (models: AnyModel[]): Map<string, Permission> => {
  const permissions = models.flatMap((model): Permission[] => {
    const { table, label: name = labelOf(table), permissions: own = {} } = model.meta;
    if (table === "admin") throw new Error('No model can use the table "admin": its permissions would be the ones of the admin');
    const group = (lang: string) => textIn(name, lang);
    const wrong = Object.keys(own).find((name) => !/^\w+$/.test(name) || (actions as readonly string[]).includes(name));
    if (wrong) throw new Error(`"${wrong}" can't be the name of a permission of ${table}`);

    return [
      ...actions.map((action) => ({ name: `${table}.${action}`, group, label: (lang: string) => authMessages(lang)[action] })),
      ...Object.entries(own).map(([name, label]) => ({ name: `${table}.${name}`, group, label: () => label })),
    ];
  });
  permissions.unshift({
    name: adminAccess,
    group: (lang) => authMessages(lang).admin,
    label: (lang) => authMessages(lang).enter,
  });
  return new Map(permissions.map((permission) => [permission.name, permission]));
};
