import { generateDrizzleJson, generateMigration, type Hint, type MissingHint } from "drizzle-kit/payload/sqlite";
import { authModels, userModelIn } from "../auth/models";
import { modelsIn as appModelsIn } from "../models/registry";
import { tableOf, type AnyModel } from "../models/table";

export type Snapshot = Awaited<ReturnType<typeof generateDrizzleJson>> & {
  /** Tables whose models are gone. They stay in the database, and in the snapshot to be able to drop them later. */
  kept?: string[];
};

/** The models of an app and, if one is the user, the ones that authentication needs. */
export const modelsIn = (module: Record<string, unknown>): AnyModel[] => {
  const models = appModelsIn(module);
  const User = userModelIn(models);
  return User ? appModelsIn({ ...models, ...authModels(User) }) : models;
};

export const snapshotOf = (models: AnyModel[], previous?: Snapshot): Promise<Snapshot> =>
  generateDrizzleJson(Object.fromEntries(models.map((model) => [model.meta.table, tableOf(model)])), previous?.id);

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

  const taken = new Set([...names(current, table!), ...(column === undefined ? (previous.kept ?? []) : [])]);
  for (const h of hints) if (h.type === "rename" && h.kind === missing.kind) taken.add(h.from.at(-1)!);
  return names(previous, nameBefore(hints, "table", [table!])).filter((name) => !taken.has(name));
};

export interface Migration {
  /** Empty if nothing changed. */
  statements: string[];
  /** Tables and columns whose data is deleted. Only with `drop`. */
  lost: string[];
  /** Tables that now have no model, and are kept. */
  orphans: string[];
  /** What to compare with the next time. */
  snapshot: Snapshot;
}

/** The snapshot with some tables of the previous one, so Drizzle doesn't delete them. */
const keepTables = (current: Snapshot, previous: Snapshot, tables: string[]): Snapshot => {
  const known = new Set(tablesOf(current).map(({ name }) => name));
  const kept = tables.filter((name) => !known.has(name));
  if (kept.length === 0) return current;
  const entities = previous.ddl.filter((entity) => kept.includes("table" in entity ? entity.table : entity.name));
  return { ...current, ddl: [...current.ddl, ...entities], kept } as Snapshot;
};

/**
 * The SQL that takes the database from one snapshot to the other. A model that is gone leaves its table as it was,
 * and a field that is gone is an error: only `drop` deletes data.
 */
export const migrate = async (
  previous: Snapshot,
  next: Snapshot,
  hints: Hint[] = [],
  { drop = false } = {},
): Promise<Migration> => {
  const current = drop ? next : keepTables(next, previous, previous.kept ?? []);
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
  if (drop) return { statements, lost: [...lostTables, ...lostColumns], orphans: [], snapshot: current };

  if (lostColumns.length > 0) {
    throw new Error(`This deletes the data of ${lostColumns.join(", ")}. If that is what you want, run it again with --drop`);
  }
  if (lostTables.length === 0) return { statements, lost: [], orphans: [], snapshot: current };
  // Known only now, because one of them could have been renamed instead.
  const kept = keepTables(next, previous, [...(previous.kept ?? []), ...lostTables]);
  return {
    statements: adaptToD1(await generateMigration(previous, kept, { hints })),
    lost: [],
    orphans: lostTables,
    snapshot: kept,
  };
};
