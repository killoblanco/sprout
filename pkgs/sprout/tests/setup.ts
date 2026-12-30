import { generateDrizzleJson, generateMigration } from "drizzle-kit/payload/sqlite";
import { tableOf } from "../models/table";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "./d1.mjs";
import { Cliente, Factura } from "./models";

/** Leaves the database with the tables of the example models, empty. */
export const resetDatabase = async () => {
  sqlite.exec("PRAGMA foreign_keys=OFF; DROP TABLE IF EXISTS factura; DROP TABLE IF EXISTS cliente; PRAGMA foreign_keys=ON");
  const tables = { cliente: tableOf(Cliente), factura: tableOf(Factura) };
  const statements = await generateMigration(await generateDrizzleJson({}), await generateDrizzleJson(tables));
  for (const statement of statements) sqlite.exec(statement);
};
