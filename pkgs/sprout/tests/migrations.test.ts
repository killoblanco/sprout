// @ts-ignore: it needs Node's types
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { adaptToD1, migrate, modelsIn, renameCandidates, snapshotOf } from "../migrations/generate";
import { Model } from "../models";
import { TextField } from "../models/fields";
import * as models from "./models";

const snapshots = async (before: object, after: object) => {
  const [previous, current] = [modelsIn({ ...before }), modelsIn({ ...after })];
  const snapshot = await snapshotOf(previous);
  return [snapshot, await snapshotOf(current, snapshot)] as const;
};

class Antes extends Model {
  static meta = { table: "cosa" };
  a = new TextField({ null: true });
}

test("includes referenced models and leaves out the rest of the module", () => {
  expect(modelsIn({ Factura: models.Factura, otro: 1, Model }).map((m) => m.meta.table)).toEqual(["factura", "cliente"]);
});

test("never uses CASCADE and indexes the relations", async () => {
  const [empty, current] = await snapshots({}, models);
  const sql = (await migrate(empty, current)).statements.join("\n");

  expect(sql).not.toMatch(/CASCADE/i);
  expect(sql).toContain("REFERENCES `cliente`(`id`)");
  expect(sql).toContain("CREATE INDEX `factura_cliente_id_idx`");
  expect(await migrate(current, current)).toMatchObject({ statements: [], lost: [], orphans: [] });
});

test("rejects a required field without a default", async () => {
  class Despues extends Antes {
    static override meta = { table: "cosa" };
    b = new TextField();
  }
  await expect(migrate(...(await snapshots({ Antes }, { Despues })))).rejects.toThrow('"b" is required');

  // A unique column recreates the table instead of adding the column.
  class Unico extends Antes {
    static override meta = { table: "cosa" };
    b = new TextField({ unique: true });
  }
  await expect(migrate(...(await snapshots({ Antes }, { Unico })))).rejects.toThrow('"b" is required');

  class ConDefault extends Antes {
    static override meta = { table: "cosa" };
    b = new TextField({ default: "NOT NULL" });
  }
  expect((await migrate(...(await snapshots({ Antes }, { ConDefault })))).statements).toHaveLength(1);
});

test("recreating a table checks the references in a way D1 accepts", async () => {
  class Obligatorio extends Model {
    static meta = { table: "cosa" };
    a = new TextField();
  }
  const { statements: sql } = await migrate(...(await snapshots({ Antes }, { Obligatorio })));

  expect(sql[0]).toBe("PRAGMA defer_foreign_keys=ON;");
  expect(sql.at(-1)).toBe("PRAGMA defer_foreign_keys=OFF;");
  expect(sql.join("\n")).toContain("pragma_foreign_key_check");
  expect(sql.join("\n")).not.toMatch(/PRAGMA foreign_keys/);
  expect(adaptToD1(["SELECT 1;\n"])).toEqual(["SELECT 1;"]);
});

test("reports the data it deletes, also when the table is recreated", async () => {
  class Vacio extends Model {
    static meta = { table: "cosa" };
  }
  class Unico extends Model {
    static meta = { table: "cosa" };
    a = new TextField({ unique: true });
  }
  const drop = async (before: object, after: object) => migrate(...(await snapshots(before, after)), [], { drop: true });
  expect((await drop({ Antes }, { Vacio })).lost).toEqual(["cosa.a"]);
  expect((await drop({ Unico }, { Vacio })).lost).toEqual(["cosa.a"]);
  expect((await drop({ Antes }, {})).lost).toEqual(["cosa"]);

  await expect(migrate(...(await snapshots({ Antes }, { Vacio })))).rejects.toThrow("deletes the data of cosa.a");
});

test("keeps the tables of the models that are gone until it is told to drop them", async () => {
  class Nueva extends Model {
    static meta = { table: "nueva" };
  }
  const { Cliente, Factura } = models;
  const isNew = (table: string) => ({ type: "create", kind: "table", entity: ["public", table] }) as const;
  const [before, after] = await snapshots({ Cliente, Factura }, { Nueva });

  const first = await migrate(before, after, [isNew("nueva")]);
  expect(first.statements).toEqual([expect.stringMatching(/^CREATE TABLE `nueva`/)]);
  expect(first.orphans.toSorted()).toEqual(["cliente", "factura"]);

  // What is stored goes through JSON. It doesn't ask again whether the next table was one of them.
  const stored = JSON.parse(JSON.stringify(first.snapshot));
  class Otra extends Nueva {
    static override meta = { table: "otra" };
  }
  const next = await snapshotOf(modelsIn({ Nueva, Otra }), stored);
  const second = await migrate(stored, next);
  expect(second.statements).toEqual([expect.stringMatching(/^CREATE TABLE `otra`/)]);
  expect(second.orphans).toEqual([]);

  // The model can come back, with its data.
  const back = await snapshotOf(modelsIn({ Nueva, Otra, Cliente, Factura }), second.snapshot);
  const third = await migrate(second.snapshot, back);
  expect(third).toMatchObject({ statements: [], orphans: [] });
  expect(third.snapshot.kept).toBeUndefined();

  const dropped = await migrate(second.snapshot, next, [], { drop: true });
  expect(dropped.lost.toSorted()).toEqual(["cliente", "factura"]);
  expect(dropped.statements.join("\n")).toContain("DROP TABLE `cliente`");
  expect(dropped.snapshot.kept).toBeUndefined();

  // Also with records that reference each other.
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  for (const sql of (await migrate(await snapshotOf([]), back)).statements) db.exec(sql);
  db.exec("INSERT INTO cliente (nombre, nit) VALUES ('Ana', '900123456-7')");
  db.exec("INSERT INTO factura (numero, cliente_id, total, creada) VALUES ('F-1', 1, 1, 1)");
  db.exec(`BEGIN; ${dropped.statements.join("\n")} COMMIT`);
});

test("asks about renames and keeps the data when they are confirmed", async () => {
  class Renombrado extends Model {
    static meta = { table: "asunto" };
    b = new TextField({ null: true });
  }
  const [previous, current] = await snapshots({ Antes }, { Renombrado });
  const table = { type: "rename_or_create", kind: "table", entity: ["public", "asunto"] } as const;
  const column = { type: "rename_or_create", kind: "column", entity: ["public", "asunto", "b"] } as const;

  await expect(migrate(previous, current)).rejects.toMatchObject({ code: "missing_hints", missingHints: [table] });
  expect(renameCandidates(previous, current, [], table)).toEqual(["cosa"]);

  const renamed = { type: "rename", kind: "table", from: ["public", "cosa"], to: ["public", "asunto"] } as const;
  await expect(migrate(previous, current, [renamed])).rejects.toMatchObject({ missingHints: [column] });
  expect(renameCandidates(previous, current, [renamed], column)).toEqual(["a"]);

  const { statements, lost } = await migrate(previous, current, [
    renamed,
    { type: "rename", kind: "column", from: ["public", "asunto", "a"], to: ["public", "asunto", "b"] },
  ]);
  expect(lost).toEqual([]);
  expect(statements.join("\n")).toContain("RENAME COLUMN `a` TO `b`");
});
