import type { Context } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { labelOf } from "../forms/form";
import { BelongsToBase } from "../models/fields/belongs-to";
import { ProtectedError } from "../models/model";
import Query from "../models/query";
import { columnKey, fieldsOf, type AnyModel } from "../models/table";
import { textIn } from "../models/text";
import type { ModelMeta } from "../models/types";
import { settingsOf } from "../settings";
import { Alert, Button, Heading } from "../ui";
import { uiMessages } from "../ui/messages";
import { metaOf, type DeleteMeta } from "./meta";
import { View, wantsJson } from "./view";

/** The name of a model for people, inside a sentence. */
export const nameOf = ({ label, table }: ModelMeta, lang: string) => {
  const name = textIn(label ?? labelOf(table), lang);
  // Not in an acronym, such as "NIT".
  return /^\p{Lu}\p{Lu}/u.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
};

/**
 * Asks for confirmation with GET and deletes with POST, so register it with `urls.all()`.
 * If other records depend on it, it says which ones and deletes nothing.
 */
export class DeleteView extends View {
  static override meta: DeleteMeta<any>;

  /** The record to delete. */
  declare target: any;
  /** What depends on it, and how many. It can't be deleted if there is something. */
  dependents: { label: string; count: number }[] = [];
  /** Something to know before confirming. */
  warning?: string;

  protected override get requires(): string {
    const { requires, model } = metaOf(this.constructor as typeof DeleteView);
    return requires ?? (this.auth ? `${model.meta.table}.delete` : "public");
  }

  /** null answers 404. By default, the one with the `:id` of the URL. */
  record(c: Context): Promise<any> {
    return new Query(metaOf(this.constructor as typeof DeleteView).model).get(Number(c.req.param("id")));
  }

  protected delete(record: any, _c: Context): Promise<void> {
    return record.delete();
  }

  /** Where to go after deleting it. */
  success(_c: Context): string {
    throw new Error(`${this.constructor.name} must implement success()`);
  }

  /** The page. Override it to put `this.renderDelete(c)` in a layout. */
  render(c: Context): JSX.Element | Promise<JSX.Element> {
    return <main class="mx-auto grid max-w-lg grid-cols-1 gap-6 p-4 md:p-8">{this.renderDelete(c)}</main>;
  }

  protected renderDelete(c: Context): JSX.Element {
    const messages = uiMessages(this.lang);
    const name = String(this.target);
    const blocked = this.dependents.length > 0;
    const number = new Intl.NumberFormat(this.lang);
    return (
      <div class="grid max-w-lg gap-6">
        <Heading title={this.title} />
        <p class="break-words">{blocked ? messages.deleteBlocked(name) : messages.deleteQuestion(name)}</p>
        {blocked && (
          <ul class="list-disc pl-5">
            {this.dependents.map(({ label, count }) => (
              <li>{count > 0 ? `${label}: ${number.format(count)}` : label}</li>
            ))}
          </ul>
        )}
        {!blocked && this.warning && <Alert>{this.warning}</Alert>}
        <form method="post" class="flex flex-wrap gap-2">
          {!blocked && (
            <Button type="submit" variant="destructive">
              {messages.delete}
            </Button>
          )}
          <Button href={this.success(c)} variant="outline">
            {messages.back}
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
    const { model, title } = metaOf(this.constructor as typeof DeleteView);
    this.title = title ?? uiMessages(this.lang).deleteTitle(nameOf(model.meta, this.lang));
    this.target = await this.record(c);
    if (!this.target) return c.notFound();

    const json = wantsJson(c);
    this.dependents = await this.findDependents(settingsOf(c).models, model);
    if (method === "POST" && this.dependents.length === 0) {
      try {
        await this.delete(this.target, c);
        const location = this.success(c);
        return json ? c.json({ location }) : c.redirect(location, 303);
      } catch (error) {
        if (!(error instanceof ProtectedError)) throw error;
        // Something that Sprout doesn't know, or that was created in the meantime.
        this.dependents = [{ label: uiMessages(this.lang).others, count: 0 }];
      }
    }
    const status = method === "POST" ? 409 : 200;
    return json ? c.json({ name: String(this.target), dependents: this.dependents }, status) : this.page(c, status);
  }

  private async findDependents(models: readonly AnyModel[], model: AnyModel) {
    const counts = models.map(async (other) => {
      const keys = [...fieldsOf(other)]
        .filter(([, field]) => field instanceof BelongsToBase && field.related() === model)
        .map(([name, field]) => columnKey(name, field));
      const totals = await Promise.all(keys.map((key) => new Query<any>(other).count({ [key]: this.target.id } as any)));
      const count = totals.reduce((sum, total) => sum + total, 0);
      // How many there are is only for those who can see them.
      const visible = !this.auth || this.can(`${other.meta.table}.view`);
      return count > 0 ? { label: textIn(other.meta.label ?? labelOf(other.meta.table), this.lang), count: visible ? count : 0 } : null;
    });
    return (await Promise.all(counts)).filter((dependent) => dependent !== null);
  }
}

export default DeleteView;
