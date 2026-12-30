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
  expect(await migrate(current, current)).toEqual({ statements: [], lost: [] });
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
  expect((await migrate(...(await snapshots({ Antes }, { Vacio })))).lost).toEqual(["cosa.a"]);
  expect((await migrate(...(await snapshots({ Unico }, { Vacio })))).lost).toEqual(["cosa.a"]);
  expect((await migrate(...(await snapshots({ Antes }, {})))).lost).toEqual(["cosa"]);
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
