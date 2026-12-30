import { integer } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import type Model from "../model";
import type { ModelClass } from "../types";
import Field from "./field";

interface BelongsToOptions {
  null?: boolean;
  unique?: boolean;
}

/** Stores the id of the related record: `cliente` is the record and `clienteId` its id. */
export class BelongsToBase extends Field<number> {
  constructor(
    readonly related: () => ModelClass<Model>,
    options?: BelongsToOptions,
  ) {
    super(options);
  }

  schema() {
    return z.int().positive();
  }

  column(name: string) {
    return integer(name);
  }
}

const BelongsTo = Object.assign(BelongsToBase, { base: BelongsToBase }) as unknown as {
  new <T extends Model>(related: () => ModelClass<T>, options: BelongsToOptions & { null: true }): T | null;
  new <T extends Model>(related: () => ModelClass<T>, options?: BelongsToOptions): T;
  base: typeof BelongsToBase;
};

export default BelongsTo;
