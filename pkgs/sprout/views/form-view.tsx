import type { Context } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import Form from "../forms/form";
import type { Submission } from "../forms/form";
import { messagesFor } from "../forms/messages";
import type { Model, Row } from "../models";
import { settingsOf } from "../settings";
import { Alert, Button, Field } from "../ui";
import { classes } from "../ui/components/props";
import { metaOf, type FormMeta } from "./meta";
import { View, wantsJson } from "./view";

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

  /** The page. Override it to put `this.renderForm()` in a layout, or to use another HTML with `this.form`. */
  render(_c: Context): JSX.Element | Promise<JSX.Element> {
    return <main class="mx-auto max-w-lg p-4 md:p-8">{this.renderForm()}</main>;
  }

  /** The title and the form, with the components of `@kevolution/sprout/ui`. Without a stylesheet they are basic HTML. */
  protected renderForm(): JSX.Element {
    const { errors, fields } = this.form;
    const wrong = fields.find((field) => field.errors.length > 0);

    return (
      <div class={classes("grid gap-6", fields.some((field) => field.multiline) ? "max-w-3xl" : "max-w-lg")}>
        <h1 class="text-2xl font-semibold text-balance break-words">{this.title}</h1>
        {/* What is saved is rarely about who writes it, so the browser shouldn't suggest their data. */}
        <form method="post" novalidate autocomplete="off" class="grid gap-6">
          {errors.length > 0 && (
            <Alert variant="destructive">
              {errors.map((error) => (
                <p>{error}</p>
              ))}
            </Alert>
          )}
          {fields.map((field) => (
            <Field field={field} autofocus={field === wrong} />
          ))}
          <Button type="submit" class="justify-self-start">
            {messagesFor(this.lang).submit}
          </Button>
        </form>
      </div>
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
