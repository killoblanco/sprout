import { z } from "zod";
import { BelongsToBase } from "../models/fields/belongs-to";
import type Field from "../models/fields/field";
import type { Locale } from "../models/fields/field";
import { BooleanField, ChoiceFieldBase } from "../models/fields/fields";
import type Model from "../models/model";
import Query from "../models/query";
import { columnKey, fieldsOf } from "../models/table";
import type { CreateInput, FieldKey, ModelClass, Row } from "../models/types";
import { explain, messagesFor } from "./messages";

export interface Choice {
  value: string;
  label: string;
  selected: boolean;
}

/** Everything needed to draw a field, with any frontend. */
export interface FormField {
  /** Name to send it with. For a relation it is the id: `clienteId`. */
  name: string;
  label: string;
  help?: string;
  /** What was written, or the current value. */
  value: string;
  errors: string[];
  /** Ready for `<input {...attributes} />`, or for `<select>` if there are choices. */
  attributes: Record<string, string | number | boolean | undefined>;
  choices?: Choice[];
}

interface FormOptions<K> {
  /** The fields that people can fill in. Anything else they send is ignored. */
  fields: readonly K[];
}

interface State {
  locale: Locale;
  values: Record<string, string>;
  choices: Record<string, Omit<Choice, "selected">[]>;
  fieldErrors: Record<string, string[]>;
  errors: string[];
}

export type Submission = Record<string, unknown>;

const labelOf = (name: string) => {
  const words = name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * A form to create or edit a record. It only has data: what to ask, what was written and what is wrong.
 * It is never modified: `open()` and `submit()` return another one, so sharing it between requests is safe.
 */
class Form<T extends Model = any, K extends FieldKey<T> = any> {
  private state?: State;

  constructor(
    readonly model: ModelClass<T>,
    private readonly options: FormOptions<K>,
  ) {}

  /** The form with the values of a record, or with the defaults of the model. */
  async open(locale: Locale, record?: Row<T> | null): Promise<Form<T, K>> {
    const values = Object.fromEntries(
      this.entries().map(([, key, field]) => {
        const value = this.initial(key, field, record);
        return [key, value === null || value === undefined ? "" : field.format(value, locale)];
      }),
    );
    return this.with({ locale, values, fieldErrors: {}, errors: [], choices: await this.choices() });
  }

  /** Validates and saves. Returns the record, or the form with what was written and its errors. */
  async submit(
    sent: Submission,
    locale: Locale,
    record?: Row<T> | null,
  ): Promise<{ record: Row<T> } | { form: Form<T, K> }> {
    const messages = messagesFor(locale.lang);
    const texts: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    const fieldErrors: Record<string, string[]> = {};
    const errors: string[] = [];

    for (const [, key, field] of this.entries()) {
      // Browsers don't send the checkboxes that are off.
      const isCheckbox = field instanceof BooleanField.base;
      if (sent[key] === undefined && !isCheckbox) {
        const value = this.initial(key, field, record);
        texts[key] = value === null || value === undefined ? "" : field.format(value, locale);
        if (value === undefined && !field.options.null) fieldErrors[key] = [messages.required];
        else values[key] = value ?? null;
        continue;
      }

      const text = typeof sent[key] === "string" ? sent[key].trim() : "";
      texts[key] = isCheckbox ? String(text !== "" && text !== "false") : text;
      if (text === "" && !isCheckbox) {
        if (field.options.null) values[key] = null;
        else fieldErrors[key] = [messages.required];
        continue;
      }

      const result = field.validator().safeParse(isCheckbox ? texts[key] === "true" : field.parse(text, locale), {
        error: (issue) => explain(issue, locale.lang, (limit) => field.format(limit, locale)),
      });
      if (!result.success) fieldErrors[key] = result.error.issues.map((issue) => issue.message);
      else if (field instanceof BelongsToBase && !(await new Query(field.related()).get(result.data as number))) {
        fieldErrors[key] = [messages.invalid];
      } else values[key] = result.data;
    }

    if (Object.keys(fieldErrors).length === 0) {
      try {
        return { record: await this.save(values, record) };
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error;
        for (const issue of error.issues) {
          const key = issue.path[0];
          const message = issue.code === "custom" && issue.params?.unique ? messages.unique : issue.message;
          if (key === undefined) errors.push(message);
          else if (Object.hasOwn(texts, key)) (fieldErrors[String(key)] ??= []).push(message);
          // The person can't fix a field that isn't in the form: the form is badly defined.
          else throw new Error(`"${String(key)}" of ${this.model.meta.table} is not in the form: ${message}`, { cause: error });
        }
      }
    }
    return { form: this.with({ locale, values: texts, fieldErrors, errors, choices: await this.choices() }) };
  }

  /** Errors that don't belong to a single field. */
  get errors(): string[] {
    return this.current().errors;
  }

  get fields(): FormField[] {
    return this.options.fields.map((name) => this.field(name));
  }

  field(name: K): FormField {
    const { values, fieldErrors, choices } = this.current();
    const [, key, field] = this.entry(name);
    const id = `${this.model.meta.table}-${key}`;
    const value = values[key]!;
    const errors = fieldErrors[key] ?? [];
    const { help, label = labelOf(String(name)) } = field.options;
    const isCheckbox = field instanceof BooleanField.base;
    const described = [help && `${id}-help`, errors.length > 0 && `${id}-errors`].filter(Boolean).join(" ");
    const options = choices[key]?.map((choice) => ({ ...choice, selected: choice.value === value }));

    return {
      name: key,
      label,
      help,
      value,
      errors,
      choices: options,
      attributes: {
        id,
        name: key,
        ...field.attributes(),
        ...(isCheckbox ? { checked: value === "true" } : options ? {} : { value }),
        required: !field.options.null && !isCheckbox,
        "aria-invalid": errors.length > 0 ? "true" : undefined,
        "aria-describedby": described || undefined,
      },
    };
  }

  toJSON() {
    return { errors: this.errors, fields: this.fields };
  }

  private async save(values: Record<string, unknown>, record?: Row<T> | null): Promise<Row<T>> {
    if (!record) {
      const model = this.model as unknown as { create(input: CreateInput<T>): Promise<Row<T>> };
      return model.create(values as CreateInput<T>);
    }
    Object.assign(record, values);
    await (record as unknown as Model).save();
    return record;
  }

  private initial(key: string, field: Field<any>, record?: Row<T> | null): unknown {
    if (record) return (record as Record<string, unknown>)[key];
    const { default: value } = field.options;
    return typeof value === "function" ? value() : value;
  }

  private async choices(): Promise<State["choices"]> {
    const lists = this.entries().map(async ([, key, field]) => {
      if (field instanceof ChoiceFieldBase) return [[key, field.choices.map((value) => ({ value, label: value }))]];
      if (!(field instanceof BelongsToBase)) return [];
      // ponytail: loads every record; needs a search once a table has thousands
      const records = (await new Query(field.related()).list()) as unknown as Model[];
      return [[key, records.map((record) => ({ value: String(record.id), label: record.toString() }))]];
    });
    return Object.fromEntries((await Promise.all(lists)).flat());
  }

  private entry(name: K): [name: string, key: string, field: Field<any>] {
    const field = fieldsOf(this.model).get(String(name));
    if (!field || !this.options.fields.includes(name)) throw new Error(`The form has no field "${String(name)}"`);
    return [String(name), columnKey(String(name), field), field];
  }

  private entries() {
    return this.options.fields.map((name) => this.entry(name));
  }

  private current(): State {
    if (!this.state) throw new Error("The form is not open yet. FormView opens it before render()");
    return this.state;
  }

  private with(state: State): Form<T, K> {
    const form = new Form<T, K>(this.model, this.options);
    form.state = state;
    return form;
  }
}

export default Form;
