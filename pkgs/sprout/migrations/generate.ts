import { generateDrizzleJson, generateMigration, type Hint, type MissingHint } from "drizzle-kit/payload/sqlite";
import { BelongsToBase } from "../models/fields/belongs-to";
import Model from "../models/model";
import { fieldsOf, tableOf, type AnyModel } from "../models/table";

export type Snapshot = Awaited<ReturnType<typeof generateDrizzleJson>>;

/** The models exported by a module, plus the ones they reference. */
export const modelsIn = (module: Record<string, unknown>): AnyModel[] => {
  const found = new Map<string, AnyModel>();

  const add = (model: AnyModel) => {
    const known = found.get(model.table);
    if (known === model) return;
    if (known) throw new Error(`Two models use the table "${model.table}"`);
    found.set(model.table, model);
    for (const field of fieldsOf(model).values()) if (field instanceof BelongsToBase) add(field.related());
  };

  for (const value of Object.values(module)) {
    // Models without a table are bases for other models.
    if (typeof value === "function" && value.prototype instanceof Model && Object.hasOwn(value, "table")) {
      add(value as unknown as AnyModel);
    }
  }
  return [...found.values()];
};

export const snapshotOf = (models: AnyModel[], previous?: Snapshot): Promise<Snapshot> =>
  generateDrizzleJson(Object.fromEntries(models.map((model) => [model.table, tableOf(model)])), previous?.id);

/**
 * D1 ignores `foreign_keys=OFF`, which Drizzle uses to recreate a table. Deferring the checks works,
 * but turning that off at the end also forgets broken references, so they are counted first: the
 * CHECK fails and D1 rolls the migration back.
 */
export const adaptToD1 = (statements: string[]): string[] =>
  statements.flatMap((statement) => {
    switch (statement.trim()) {
      case "PRAGMA foreign_keys=OFF;":
        return ["PRAGMA defer_foreign_keys=ON;"];
      case "PRAGMA foreign_keys=ON;":
        return [
          "CREATE TABLE `__sprout_check` (`broken_references` integer CHECK (`broken_references` = 0));",
          "INSERT INTO `__sprout_check` SELECT count(*) FROM pragma_foreign_key_check;",
          "DROP TABLE `__sprout_check`;",
          "PRAGMA defer_foreign_keys=OFF;",
        ];
      default:
        return [statement.trim()];
    }
  });

/** The name that a table or column had in the previous snapshot. */
const nameBefore = (hints: Hint[], kind: "table" | "column", path: string[]): string => {
  const rename = hints.find((h) => h.type === "rename" && h.kind === kind && h.to.slice(1).join(".") === path.join("."));
  return (rename?.type === "rename" ? rename.from.at(-1) : path.at(-1))!;
};

const columnsOf = (snapshot: Snapshot) => snapshot.ddl.filter((entity) => entity.entityType === "columns");
const tablesOf = (snapshot: Snapshot) => snapshot.ddl.filter((entity) => entity.entityType === "tables");

/** What the new table or column could have been called: whatever is gone and not already renamed. */
export const renameCandidates = (previous: Snapshot, current: Snapshot, hints: Hint[], missing: MissingHint): string[] => {
  const [, table, column] = missing.entity as readonly string[];
  const names = (snapshot: Snapshot, inTable: string) =>
    column === undefined
      ? tablesOf(snapshot).map((entity) => entity.name)
      : columnsOf(snapshot).flatMap((entity) => (entity.table === inTable ? [entity.name] : []));

  const taken = new Set(names(current, table!));
  for (const h of hints) if (h.type === "rename" && h.kind === missing.kind) taken.add(h.from.at(-1)!);
  return names(previous, nameBefore(hints, "table", [table!])).filter((name) => !taken.has(name));
};

export interface Migration {
  /** Empty if nothing changed. */
  statements: string[];
  /** Tables and columns whose data is deleted. */
  lost: string[];
}

/** The SQL that takes the database from one snapshot to the other. */
export const migrate = async (previous: Snapshot, current: Snapshot, hints: Hint[] = []): Promise<Migration> => {
  const statements = adaptToD1(await generateMigration(previous, current, { hints }));

  const oldTables = new Set(tablesOf(previous).map(({ name }) => name));
  const oldColumns = new Set(columnsOf(previous).map(({ table, name }) => `${table}.${name}`));
  const keptTables = new Set(tablesOf(current).map(({ name }) => nameBefore(hints, "table", [name])));
  const keptColumns = new Set<string>();

  for (const { table, name, notNull, default: value } of columnsOf(current)) {
    const oldTable = nameBefore(hints, "table", [table]);
    const oldName = `${oldTable}.${nameBefore(hints, "column", [table, name])}`;
    keptColumns.add(oldName);

    if (oldTables.has(oldTable) && !oldColumns.has(oldName) && notNull && value === null) {
      throw new Error(
        `"${name}" is required, but the existing rows of "${table}" have no value for it. ` +
          "Give the field a fixed `default` or make it `null: true`",
      );
    }
  }

  const lostTables = [...oldTables].filter((name) => !keptTables.has(name));
  const lostColumns = [...oldColumns].filter((name) => !keptColumns.has(name) && !lostTables.includes(name.split(".")[0]!));
  return { statements, lost: [...lostTables, ...lostColumns] };
};
