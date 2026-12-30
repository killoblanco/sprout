import type { Context } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { FormField } from "../forms";
import Form from "../forms/form";
import type { Submission } from "../forms/form";
import { messagesFor } from "../forms/messages";
import type { Model, Row } from "../models";
import { settingsOf } from "../settings";
import { metaOf, type FormMeta } from "./meta";
import { View, wantsJson } from "./view";

const Checkboxes = ({ field }: { field: FormField }) => {
  const groups = Map.groupBy(field.choices ?? [], ({ group }) => group);
  return (
    <fieldset id={String(field.attributes.id)}>
      <legend>{field.label}</legend>
      {[...groups].map(([group, choices]) => (
        <p>
          {group && <b>{group}: </b>}
          {choices.map(({ value, label, selected }) => (
            <label>
              <input type="checkbox" name={field.name} value={value} checked={selected} /> {label}{" "}
            </label>
          ))}
        </p>
      ))}
    </fieldset>
  );
};

const Control = ({ field }: { field: FormField }) => {
  if (!field.choices) return <input {...field.attributes} />;
  return (
    <select {...field.attributes}>
      <option value="">—</option>
      {field.choices.map(({ value, label, selected }) => (
        <option value={value} selected={selected}>
          {label}
        </option>
      ))}
    </select>
  );
};

const Field = ({ field }: { field: FormField }) => {
  const id = String(field.attributes.id);
  return (
    <div>
      {field.multiple ? (
        <Checkboxes field={field} />
      ) : (
        <>
          <label for={id}>{field.label}</label> <Control field={field} />
        </>
      )}
      {field.help && <small id={`${id}-help`}>{field.help}</small>}
      {field.errors.length > 0 && <strong id={`${id}-errors`}>{field.errors.join(". ")}</strong>}
    </div>
  );
};

/**
 * Creates or edits a record with a form. It answers GET and POST, so register it with `urls.all()`.
 * Asked for JSON, it describes the form and its errors, for frontends that don't use its HTML.
 */
export class FormView extends View {
  static override meta: FormMeta<any>;

  declare form: Form;

  /** Override it if the form depends on the request. */
  protected createForm(_c: Context, _record?: any): Form | Promise<Form> {
    const { model, fields } = metaOf(this.constructor as typeof FormView);
    return new Form(model, { fields });
  }

  protected override get requires(): string {
    const { requires, model } = metaOf(this.constructor as typeof FormView);
    if (requires !== undefined) return requires;
    // Without authentication there is nobody to ask for permissions.
    return this.auth ? `${model.meta.table}.${this.record ? "update" : "create"}` : "public";
  }

  /** The record to edit; null answers 404. Without this method the form creates records. */
  record?(c: Context): Promise<Row<Model> | null>;

  /** Where to go after saving. */
  success(record: Row<Model>, c: Context): string {
    throw new Error(`${this.constructor.name} must implement success()`);
  }

  /** Basic HTML, without styles. Override it to use another one with `this.form`. */
  render(_c: Context): JSX.Element | Promise<JSX.Element> {
    return (
      <>
        <h1>{this.title}</h1>
        <form method="post" novalidate>
          {this.form.errors.length > 0 && (
            <ul role="alert">
              {this.form.errors.map((error) => (
                <li>{error}</li>
              ))}
            </ul>
          )}
          {this.form.fields.map((field) => (
            <Field field={field} />
          ))}
          <button type="submit">{messagesFor(this.lang).submit}</button>
        </form>
      </>
    );
  }

  override async respond(c: Context): Promise<Response> {
    const { method } = c.req;
    if (method !== "GET" && method !== "HEAD" && method !== "POST") {
      return c.text("Method Not Allowed", 405, { Allow: "GET, HEAD, POST" });
    }

    const record = await this.record?.(c);
    if (record === null) return c.notFound();

    const locale = { lang: this.lang, timeZone: settingsOf(c).timeZone };
    const json = wantsJson(c);
    this.form = await this.createForm(c, record);

    if (method !== "POST") {
      this.form = await this.form.open(locale, record);
      return json ? c.json(this.form) : this.page(c);
    }

    const type = c.req.header("Content-Type") ?? "";
    if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(type)) {
      return c.text("Send the form as FormData or URLSearchParams", 415);
    }

    const result = await this.form.submit((await c.req.parseBody({ all: true })) as Submission, locale, record);
    if ("form" in result) {
      this.form = result.form;
      return json ? c.json(this.form, 422) : this.page(c, 422);
    }

    const saved = result.record as Row<Model>;
    const location = this.success(saved, c);
    return json ? c.json({ id: saved.id, location }, record ? 200 : 201) : c.redirect(location, 303);
  }
}

export default FormView;
