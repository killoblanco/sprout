import { generateDrizzleJson, generateMigration } from "drizzle-kit/payload/sqlite";
import { modelsIn, snapshotOf } from "../migrations/generate";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "./d1.mjs";
import * as models from "./models";

/** Leaves the database with the tables of the example models, empty. */
export const resetDatabase = async () => {
  const all = modelsIn(models);
  const drop = all.map((model) => `DROP TABLE IF EXISTS "${model.meta.table}";`).join(" ");
  sqlite.exec(`PRAGMA foreign_keys=OFF; ${drop} PRAGMA foreign_keys=ON`);
  for (const statement of await generateMigration(await generateDrizzleJson({}), await snapshotOf(all))) sqlite.exec(statement);
};
