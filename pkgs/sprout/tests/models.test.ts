import { generateDrizzleJson, generateMigration } from "drizzle-kit/payload/sqlite";
import { beforeEach, expect, test } from "vitest";
import { Model } from "../models";
import { ChoiceField, TextField } from "../models/fields";
import { tableOf } from "../models/table";
// @ts-ignore: plain JavaScript, it needs Node's types
import { sqlite } from "./d1.mjs";
import { Cliente, Factura } from "./models";

beforeEach(async () => {
  sqlite.exec("PRAGMA foreign_keys=OFF; DROP TABLE IF EXISTS factura; DROP TABLE IF EXISTS cliente; PRAGMA foreign_keys=ON");
  const tables = { cliente: tableOf(Cliente), factura: tableOf(Factura) };
  const statements = await generateMigration(await generateDrizzleJson({}), await generateDrizzleJson(tables));
  for (const statement of statements) sqlite.exec(statement);
});

const nuevoCliente = () => Cliente.create({ nombre: "Ana", nit: "900123456-7" });

test("creates with defaults and reads back the same values", async () => {
  const cliente = await nuevoCliente();
  const creada = await Factura.create({ numero: "F-1", total: 1050, clienteId: cliente.id });
  const factura = (await Factura.get(creada.id))!;

  expect(factura).toBeInstanceOf(Factura);
  expect(factura).toMatchObject({ numero: "F-1", total: 1050, cuotas: 1, estado: "borrador", activa: true });
  expect(factura.creada).toEqual(creada.creada);
  expect(cliente.nota).toBeNull();
  expect(await Factura.get(99)).toBeNull();
});

test("validates on create and save, with an error per field", async () => {
  await expect(Cliente.create({ nombre: "", nit: "1" })).rejects.toMatchObject({
    issues: [{ path: ["nombre"] }, { path: ["nit"], message: "NIT inválido" }],
  });

  const cliente = await nuevoCliente();
  cliente.nombre = "x".repeat(21);
  await expect(cliente.save()).rejects.toMatchObject({ issues: [{ path: ["nombre"] }] });
  expect((await Cliente.get(cliente.id))!.nombre).toBe("Ana");
});

test("reports a repeated unique value as a field error", async () => {
  await nuevoCliente();
  await expect(nuevoCliente()).rejects.toMatchObject({ issues: [{ path: ["nit"], message: "Already exists" }] });
});

test("filters, and rejects an undefined filter instead of returning everything", async () => {
  const cliente = await nuevoCliente();
  await Factura.create({ numero: "F-1", total: 1, clienteId: cliente.id });
  await Factura.create({ numero: "F-2", total: 2, clienteId: cliente.id, estado: "pagada" });

  expect((await Factura.list()).map((f) => f.numero)).toEqual(["F-1", "F-2"]);
  expect((await Factura.list({ estado: "pagada", clienteId: cliente.id })).map((f) => f.numero)).toEqual(["F-2"]);
  expect(await Cliente.list({ nota: null })).toHaveLength(1);
  await expect(Factura.list({ clienteId: undefined })).rejects.toThrow("undefined");
});

test("loads relations only when asked", async () => {
  const cliente = await nuevoCliente();
  const { id } = await Factura.create({ numero: "F-1", total: 1, clienteId: cliente.id });

  const sola = (await Factura.get(id))!;
  expect(() => sola.titulo).toThrow('.with("cliente")');
  expect(() => JSON.stringify(sola)).not.toThrow();

  const factura = (await Factura.with("cliente").get(id))!;
  expect(factura.titulo).toBe("F-1 de Ana");
  expect(factura.cliente).toBeInstanceOf(Cliente);
  expect((await Cliente.with("ultimaFactura").get(cliente.id))!.ultimaFactura).toBeNull();

  factura.clienteId = 99;
  expect(() => factura.cliente).toThrow("not loaded");
});

test("saves changes, including a relation", async () => {
  const cliente = await nuevoCliente();
  const otro = await Cliente.create({ nombre: "Luis", nit: "900123456-8" });
  const { id } = await Factura.create({ numero: "F-1", total: 1, clienteId: cliente.id });
  const factura = (await Factura.with("cliente").get(id))!;

  factura.cliente = (await Factura.with("cliente").list())[0]!.cliente;
  factura.clienteId = otro.id;
  factura.activa = false;
  await factura.save();
  expect(await Factura.get(id)).toMatchObject({ clienteId: otro.id, activa: false });
});

test("explains broken references", async () => {
  const cliente = await nuevoCliente();
  await expect(Factura.create({ numero: "F-1", total: 1, clienteId: 99 })).rejects.toThrow("doesn't exist");

  const factura = await Factura.create({ numero: "F-1", total: 1, clienteId: cliente.id });
  await expect(cliente.delete()).rejects.toThrow("other records reference it");

  await factura.delete();
  await cliente.delete();
  expect(await Cliente.list()).toEqual([]);
  await expect(cliente.save()).rejects.toThrow("no longer exists");
});

// Never runs: `tsc` checks that every line marked below fails to compile.
export const types = async () => {
  const factura = await Factura.create({ numero: "1", total: 1, clienteId: 1 });
  // @ts-expect-error: the relation was not loaded
  factura.cliente;
  // @ts-expect-error: the id is read-only
  factura.id = 3;
  // @ts-expect-error: not one of the choices
  factura.estado = "otra";
  // @ts-expect-error: numero is missing
  await Factura.create({ total: 1, clienteId: 1 });
  // @ts-expect-error: a getter is not a column
  await Factura.list({ titulo: "a" });
  // @ts-expect-error: not a relation
  Factura.with("numero");
  // @ts-expect-error: records are not created with new
  new Factura();
  // @ts-expect-error: unknown option
  new TextField({ maximo: 3 });
  // @ts-expect-error: the default is not one of the choices
  new ChoiceField(["a"], { default: "b" });

  class SinTabla extends Model {}
  // @ts-expect-error: `static table` is missing
  await SinTabla.get(1);
};
