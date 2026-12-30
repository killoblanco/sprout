import { integer, text } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import Field, { field, type Defaulted, type FieldOptions } from "./field";

interface RangeOptions<T> extends FieldOptions<T> {
  min?: number;
  max?: number;
}

export const TextField = field(
  class TextField extends Field<string> {
    constructor(override readonly options: RangeOptions<string> = {}) {
      super(options);
    }

    schema() {
      let schema = z.string();
      if (this.options.min !== undefined) schema = schema.min(this.options.min);
      if (this.options.max !== undefined) schema = schema.max(this.options.max);
      return schema;
    }

    column(name: string) {
      return text(name);
    }
  },
);

export const IntegerField = field(
  class IntegerField extends Field<number> {
    constructor(override readonly options: RangeOptions<number> = {}) {
      super(options);
    }

    schema() {
      let schema = z.int();
      if (this.options.min !== undefined) schema = schema.min(this.options.min);
      if (this.options.max !== undefined) schema = schema.max(this.options.max);
      return schema;
    }

    column(name: string) {
      return integer(name);
    }
  },
);

/** Money as an integer number of cents, because D1 has no exact decimals. */
export const MoneyField = field(class MoneyField extends IntegerField.base {});

export const BooleanField = field(
  class BooleanField extends Field<boolean> {
    schema() {
      return z.boolean();
    }

    column(name: string) {
      return integer(name, { mode: "boolean" });
    }
  },
);

export const DateTimeField = field(
  class DateTimeField extends Field<Date> {
    schema() {
      return z.date();
    }

    column(name: string) {
      return integer(name, { mode: "timestamp_ms" });
    }
  },
);

class ChoiceFieldBase extends Field<string> {
  constructor(
    readonly choices: readonly string[],
    options?: FieldOptions<string>,
  ) {
    super(options);
  }

  schema() {
    return z.enum(this.choices);
  }

  column(name: string) {
    return text(name);
  }
}

export const ChoiceField = Object.assign(ChoiceFieldBase, { base: ChoiceFieldBase }) as unknown as {
  new <const C extends readonly string[]>(
    choices: C,
    options: FieldOptions<C[number]> & { null: true },
  ): C[number] | null;
  new <const C extends readonly string[]>(
    choices: C,
    options: FieldOptions<C[number]> & { default: C[number] | (() => C[number]) },
  ): Defaulted<C[number]>;
  new <const C extends readonly string[]>(choices: C, options?: FieldOptions<C[number]>): C[number];
  base: typeof ChoiceFieldBase;
};
