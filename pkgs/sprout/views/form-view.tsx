import type { Context } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { FormField } from "../forms";
import Form from "../forms/form";
import type { Submission } from "../forms/form";
import { messagesFor } from "../forms/messages";
import type { Model, Row } from "../models";
import { metaOf, type FormMeta } from "./meta";
import { View } from "./view";

const Control = ({ field }: { field: FormField }) => {
  if (!field.choices) return <input {...field.attributes} />;
  return (
    <select {...field.attributes}>
      <option value="">—</option>
      {field.choices.map(({ label, ...option }) => (
        <option {...option}>{label}</option>
      ))}
    </select>
  );
};

/**
 * Creates or edits a record with a form. It answers GET and POST, so register it with `urls.all()`.
 * Asked for JSON, it describes the form and its errors, for frontends that don't use its HTML.
 */
export class FormView extends View {
  static override meta: FormMeta<any>;

  form = this.createForm();

  protected createForm(): Form {
    const { model, fields } = metaOf(this.constructor as typeof FormView);
    return new Form(model, { fields });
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
            <p>
              <label for={String(field.attributes.id)}>{field.label}</label> <Control field={field} />
              {field.help && <small id={`${field.attributes.id}-help`}>{field.help}</small>}
              {field.errors.length > 0 && <strong id={`${field.attributes.id}-errors`}>{field.errors.join(". ")}</strong>}
            </p>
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

    const locale = { lang: this.lang, timeZone: c.get("timeZone") ?? "UTC" };
    // The same URL answers HTML and JSON: without this, the browser could show the JSON when going back.
    c.header("Vary", "Accept");
    const wantsJson = c.req.header("Accept")?.includes("application/json");

    if (method !== "POST") {
      this.form = await this.form.open(locale, record);
      return wantsJson ? c.json(this.form) : this.page(c);
    }

    const type = c.req.header("Content-Type") ?? "";
    if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(type)) {
      return c.text("Send the form as FormData or URLSearchParams", 415);
    }

    const result = await this.form.submit((await c.req.parseBody()) as Submission, locale, record);
    if ("form" in result) {
      this.form = result.form;
      return wantsJson ? c.json(this.form, 422) : this.page(c, 422);
    }

    const saved = result.record as Row<Model>;
    const location = this.success(saved, c);
    return wantsJson ? c.json({ id: saved.id, location }, record ? 200 : 201) : c.redirect(location, 303);
  }
}

export default FormView;
