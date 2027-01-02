import { integer, text } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { messagesFor } from "../../forms/messages";
import Field, { field, type Defaulted, type FieldOptions, type Locale } from "./field";
import { fromLocalTime, toLocalTime } from "./time-zone";

interface RangeOptions<T> extends FieldOptions<T> {
  min?: number;
  max?: number;
}

interface TextOptions extends RangeOptions<string> {
  /** For long texts, with several lines. */
  multiline?: boolean;
}

export const TextField = field(
  class TextField extends Field<string> {
    constructor(override readonly options: TextOptions = {}) {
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

    override attributes(): Record<string, string | number | undefined> {
      const { min, max, multiline } = this.options;
      return { ...(multiline ? {} : { type: "text" }), minlength: min, maxlength: max };
    }

    /** Browsers send two characters per line break, but count one for the `maxlength`. */
    override parse(text: string, _locale: Locale): unknown {
      return this.options.multiline ? text.replace(/\r\n?/g, "\n") : text;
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

    override attributes(): Record<string, string | number | undefined> {
      return { type: "number", step: 1, min: this.options.min, max: this.options.max };
    }

    override parse(text: string, _locale: Locale): unknown {
      return /^[+-]?\d+$/.test(text) ? Number(text) : text;
    }
  },
);

/** Money as an integer number of cents, because D1 has no exact decimals. */
export const MoneyField = field(
  class MoneyField extends IntegerField.base {
    override attributes() {
      return { type: "text", inputmode: "decimal" };
    }

    /** Only accepts the separators of the language: guessing could turn 1.500 into 1,50. */
    override parse(text: string, { lang }: Locale): unknown {
      const parts = new Intl.NumberFormat(lang, { useGrouping: true }).formatToParts(1234567.8);
      const separator = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
      const amount = new RegExp(
        `^(-?)(\\d+|\\d{1,3}(?:[${separator("group")}]\\d{3})+)(?:[${separator("decimal")}](\\d{1,2}))?$`,
      );

      const match = text.match(amount);
      if (!match) return text;
      const [, sign, whole, cents = ""] = match;
      return Number(sign + whole!.replace(/\D/g, "") + cents.padEnd(2, "0"));
    }

    override format(cents: number, { lang }: Locale) {
      return new Intl.NumberFormat(lang, { minimumFractionDigits: 2, useGrouping: false }).format(cents / 100);
    }

    override display(cents: number, { lang }: Locale) {
      // "always", because Spanish writes 1500,50 but 15.000,50, which is hard to compare in a column.
      return new Intl.NumberFormat(lang, { minimumFractionDigits: 2, useGrouping: "always" }).format(cents / 100);
    }
  },
);

export const BooleanField = field(
  class BooleanField extends Field<boolean> {
    schema() {
      return z.boolean();
    }

    column(name: string) {
      return integer(name, { mode: "boolean" });
    }

    override attributes() {
      return { type: "checkbox" };
    }

    override parse(text: string) {
      return text !== "false";
    }

    override display(value: boolean, { lang }: Locale) {
      return messagesFor(lang)[value ? "yes" : "no"];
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

    override attributes() {
      return { type: "datetime-local" };
    }

    override parse(text: string, { timeZone }: Locale) {
      return fromLocalTime(text, timeZone) ?? text;
    }

    override format(date: Date, { timeZone }: Locale) {
      return toLocalTime(date, timeZone);
    }

    override display(date: Date, { lang, timeZone }: Locale) {
      return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
    }
  },
);

export class ChoiceFieldBase extends Field<string> {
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

  override attributes() {
    return {};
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
