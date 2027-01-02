import { beforeEach, expect, test } from "vitest";
import { type ListOptions, Model } from "../models";
import { ChoiceField, TextField } from "../models/fields";
import { Cliente, Factura } from "./models";
import { resetDatabase } from "./setup";

beforeEach(resetDatabase);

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
  // @ts-expect-error: `static meta` is missing
  await SinTabla.get(1);
};

test("lists in order, by pages and counting", async () => {
  const ana = await Cliente.create({ nombre: "Ana", nit: "900123456-1" });
  const alvaro = await Cliente.create({ nombre: "álvaro", nit: "900123456-2" });
  for (const [numero, total, cliente] of [["1", 300, ana], ["2", 100, alvaro], ["3", 300, ana], ["4", 200, alvaro]] as const) {
    await Factura.create({ numero, total, clienteId: cliente.id });
  }
  const numeros = async (options: ListOptions<Factura>) => (await Factura.list({}, options)).map(({ numero }) => numero).join("");

  expect(await numeros({ sort: "total" })).toBe("2413");
  // With the same total, the latest first.
  expect(await numeros({ sort: "-total" })).toBe("3142");
  expect(await numeros({ sort: "cliente.nombre" })).toBe("2413");
  expect(await numeros({ sort: "-total", limit: 2, offset: 1 })).toBe("14");
  expect(await numeros({ offset: 3 })).toBe("4");
  expect(await Factura.count()).toBe(4);
  expect(await Factura.count({ clienteId: ana.id })).toBe(2);
  // @ts-expect-error: the text of a relation is not in the database
  await expect(Factura.list({}, { sort: "cliente" })).rejects.toThrow("can't be sorted");
  // @ts-expect-error
  await expect(Factura.list({}, { sort: "nada" })).rejects.toThrow('no field "nada"');
});

test("searches without accents or capitals, also in relations", async () => {
  const jose = await Cliente.create({ nombre: "José Ñáñez", nit: "900123456-1", nota: "100%_seguro" });
  const ana = await Cliente.create({ nombre: "ANA PÉREZ", nit: "900123456-2" });
  await Factura.create({ numero: "F-1", total: 1, clienteId: jose.id });
  await Factura.create({ numero: "F-2", total: 1, clienteId: ana.id });
  const buscar = async (text: string) => {
    const search = { text, in: ["nombre", "nit", "nota"] } as const;
    const found = await Cliente.list({}, { search });
    expect(await Cliente.count({}, { search })).toBe(found.length);
    return found.map(({ id }) => id);
  };

  expect(await buscar("jose")).toEqual([jose.id]);
  expect(await buscar("JOSÉ nanez")).toEqual([jose.id]);
  expect(await buscar("pérez ana")).toEqual([ana.id]);
  expect(await buscar("ana 900123456-1")).toEqual([]);
  expect(await buscar("%")).toEqual([jose.id]);
  expect(await buscar("' OR 1=1 --")).toEqual([]);
  expect(await buscar("a".repeat(60))).toEqual([]);
  expect(await buscar("  ")).toEqual([jose.id, ana.id]);

  const search = { text: "f- jose", in: ["numero", "cliente.nombre"] } as const;
  expect(await Factura.list({}, { search })).toMatchObject([{ numero: "F-1" }]);
  expect(await Factura.count({}, { search })).toBe(1);
  // Its cents would match, but not what people see.
  await expect(Factura.list({}, { search: { text: "1", in: ["total"] } })).rejects.toThrow("can't be searched");
});

test("the filters of a query add up", async () => {
  const ana = await Cliente.create({ nombre: "Ana", nit: "900123456-1" });
  const eva = await Cliente.create({ nombre: "Eva", nit: "900123456-2" });
  const soloAna = Cliente.where({ nombre: "Ana" });
  expect(await soloAna.get(ana.id)).toMatchObject({ nombre: "Ana" });
  expect(await soloAna.get(eva.id)).toBeNull();
  expect(await soloAna.list({ nombre: "Eva" })).toEqual([]);
  expect(await soloAna.count()).toBe(1);
  expect(await Cliente.get(Number("abc"))).toBeNull();
});
