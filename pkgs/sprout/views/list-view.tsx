import type { Context, Handler } from "hono";
import type { Child } from "hono/jsx";
import type { JSX } from "hono/jsx/jsx-runtime";
import { BelongsToBase } from "../models/fields/belongs-to";
import Query, { isSearchable, isSortable, resolvePath } from "../models/query";
import { fieldsOf, type AnyModel } from "../models/table";
import { settingsOf } from "../settings";
import { Button, DataTable, Heading, Input, Pagination, type Column } from "../ui";
import { uiMessages } from "../ui/messages";
import { classes, focusRing } from "../ui/components/props";
import { columnOf, valueOf } from "./columns";
import { metaOf, type ListMeta } from "./meta";
import { View, wantsJson } from "./view";

const pageSize = 25;

/** The fields by which the columns with their own cell sort. */
const sortsOf = (columns: ListMeta<any>["columns"]) =>
  columns.flatMap((column) => (typeof column === "string" || !column.sort ? [] : [column.sort]));

export interface List {
  /** The records of the page. */
  rows: any[];
  columns: Column<any>[];
  /** How many there are in all the pages. */
  count: number;
  page: number;
  pages: number;
  /** What is searched. */
  text: string;
  sort?: string;
}

/**
 * Lists the records of a model, with search, order and pages, which go in the URL.
 * Asked for JSON, it answers the same records, for frontends that don't use its HTML.
 */
export class ListView extends View {
  static override meta: ListMeta<any>;

  declare list: List;

  static override guarded(...requires: string[]): Handler {
    const { model, columns, search = [], sort } = metaOf(this);
    const named = columns.filter((column) => typeof column === "string");
    // Fails when the app starts, not in the first request.
    for (const name of named) columnOf(model, name, { lang: "en", timeZone: "UTC" });
    const wrong = search.find((name: string) => !isSearchable(resolvePath(model, name)));
    if (wrong) throw new Error(`${this.name} can't search in "${wrong}": it is not a text`);
    for (const name of [sort?.replace(/^-/, ""), ...sortsOf(columns)]) {
      if (name && !isSortable(resolvePath(model, name))) throw new Error(`${this.name} can't be sorted by "${name}"`);
    }
    return super.guarded(...requires);
  }

  protected override get requires(): string {
    const { requires, model } = metaOf(this.constructor as typeof ListView);
    // Without authentication there is nobody to ask for permissions.
    return requires ?? (this.auth ? `${model.meta.table}.view` : "public");
  }

  /** The records that can be seen. Override it to limit them: `Factura.where({ vendedorId: this.user!.id })`. */
  protected query(_c: Context): Query<any, any> {
    return new Query(metaOf(this.constructor as typeof ListView).model);
  }

  /** Where the first column goes. */
  protected link?(record: any, c: Context): string | undefined;

  /** The columns, once `this.list.rows` are loaded. By default, the ones of the meta. */
  protected columns(c: Context): Column<any>[] | Promise<Column<any>[]> {
    const { model, columns } = metaOf(this.constructor as typeof ListView);
    const locale = { lang: this.lang, timeZone: settingsOf(c).timeZone };
    return columns.map((column) => (typeof column === "string" ? columnOf(model, column, locale) : (column as Column<any>)));
  }

  /** What goes next to the title, such as a button to create a record. */
  protected actions?(c: Context): Child;

  /** The page. Override it to put `this.renderList(c)` in a layout, or to use another HTML with `this.list`. */
  render(c: Context): JSX.Element | Promise<JSX.Element> {
    return <main class="mx-auto grid max-w-5xl grid-cols-1 gap-6 p-4 md:p-8">{this.renderList(c)}</main>;
  }

  /** The title, the search, the table and the pages, with the components of `@kevolution/sprout/ui`. */
  protected renderList(c: Context): JSX.Element {
    const { rows, count, page, pages, text, sort } = this.list;
    const { search = [] } = metaOf(this.constructor as typeof ListView);
    const messages = uiMessages(this.lang);
    const current = new URL(c.req.url).searchParams;

    const url = (changes: Record<string, string>) => {
      const params = new URLSearchParams(current);
      for (const [name, value] of Object.entries(changes)) value ? params.set(name, value) : params.delete(name);
      return `${c.req.path}${params.size > 0 ? `?${params}` : ""}`;
    };
    const [first, ...others] = this.list.columns;
    const columns = this.link && first ? [{ ...first, cell: (row: any) => this.linked(first, row, c) }, ...others] : this.list.columns;

    return (
      <>
        <Heading title={this.title}>{this.actions?.(c)}</Heading>
        {search.length > 0 && (
          <form role="search" class="flex flex-wrap gap-2">
            {/* A form with GET replaces the whole query, so the rest of it goes too. */}
            {[...current].map(([name, value]) =>
              name === "q" || name === "page" ? null : <input type="hidden" name={name} value={value} />,
            )}
            <Input type="search" name="q" value={text} aria-label={messages.search} autocomplete="off" class="max-w-sm min-w-0 flex-1" />
            <Button type="submit" variant="outline">
              {messages.search}
            </Button>
            {text && (
              <Button href={url({ q: "", page: "" })} variant="ghost">
                {messages.clear}
              </Button>
            )}
          </form>
        )}
        <DataTable
          rows={rows}
          columns={columns}
          empty={text ? messages.notFound(text) : messages.empty}
          sort={sort}
          sortUrl={(next) => url({ sort: next, page: "" })}
        />
        <Pagination page={page} pages={pages} count={count} lang={this.lang} url={(n) => url({ page: n > 1 ? String(n) : "" })} />
      </>
    );
  }

  override async respond(c: Context): Promise<Response> {
    const meta = metaOf(this.constructor as typeof ListView);
    const model: AnyModel = meta.model;
    const names = meta.columns.filter((column) => typeof column === "string") as string[];

    // Only what the view offers: the URL can't choose other fields.
    const text = meta.search?.length ? (c.req.query("q") ?? "").trim().slice(0, 100) : "";
    const asked = c.req.query("sort");
    const sortable = [...names.filter((name) => isSortable(resolvePath(model, name))), ...sortsOf(meta.columns)];
    const sort: any = asked && sortable.includes(asked.replace(/^-/, "")) ? asked : meta.sort;
    const search: any = text ? { text, in: meta.search } : undefined;

    const query = this.query(c);
    const count = await query.count({}, { search });
    const pages = Math.max(1, Math.ceil(count / pageSize));
    const wanted = Number(c.req.query("page") ?? 1);
    const page = Number.isSafeInteger(wanted) ? Math.min(Math.max(wanted, 1), pages) : 1;

    // Only the relations that are shown, unless a cell with its own code may need any of them.
    const relations = [...fieldsOf(model)].filter(([, field]) => field instanceof BelongsToBase).map(([name]) => name);
    const shown = names.map((name) => name.split(".")[0]!);
    const needed = names.length < meta.columns.length ? relations : relations.filter((name) => shown.includes(name));
    const offset = (page - 1) * pageSize;
    const rows = count > 0 ? await query.with(...(needed as any[])).list({}, { sort, search, limit: pageSize, offset }) : [];

    if (wantsJson(c)) {
      const records = rows.map((row: any) => {
        const values = names.map((name) => {
          const value = valueOf(model, name, row);
          return [name, relations.includes(name) && value ? { id: (value as any).id, label: String(value) } : value];
        });
        return { id: row.id, ...Object.fromEntries(values) };
      });
      return c.json({ count, page, pages, rows: records });
    }

    this.list = { rows, columns: [], count, page, pages, text, sort };
    this.list.columns = await this.columns(c);
    return this.page(c);
  }

  private linked(column: Column<any>, row: any, c: Context): Child {
    const href = this.link!(row, c);
    if (!href) return column.cell(row);
    return (
      <a href={href} class={classes("rounded-sm font-medium underline-offset-4 hover:underline", focusRing)} translate="no">
        {column.cell(row)}
      </a>
    );
  }
}

export default ListView;
