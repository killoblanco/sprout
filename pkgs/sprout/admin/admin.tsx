import { Hono, type Context } from "hono";
import type { Child } from "hono/jsx";
import type Auth from "../auth/auth";
import { authMessages } from "../auth/messages";
import { authModels, Role } from "../auth/models";
import { adminAccess } from "../auth/permissions";
import { labelOf } from "../forms/form";
import type { Row } from "../models";
import { TextField } from "../models/fields/fields";
import { fieldsOf, type AnyModel } from "../models/table";
import { type Text, textIn } from "../models/text";
import type { PluginParts } from "../plugin";
import type { Settings } from "../settings";
import { Button, Layout, Logo } from "../ui";
import type { LayoutItem, LayoutLink } from "../ui/components/layout";
import { classes, focusRing } from "../ui/components/props";
import { uiMessages } from "../ui/messages";
import { DeleteView, nameOf } from "../views/delete-view";
import { FormView } from "../views/form-view";
import { ListView } from "../views/list-view";
import { metaOf } from "../views/meta";
import { View } from "../views/view";
import { AuthAdmin, RoleAdmin, UserAdmin } from "./auth-admins";
import { Home } from "./home";
import { AccessIcon, HomeIcon, ModelIcon, PluginIcon, RolesIcon, UsersIcon } from "./icons";
import { adminMetaOf, ModelAdmin, type AdminAction, type AdminMeta } from "./model-admin";

/** A model of the admin, ready to create its pages. */
export interface Entry {
  ModelAdmin: new (...args: ConstructorParameters<typeof ModelAdmin>) => ModelAdmin;
  model: AnyModel;
  meta: Partial<AdminMeta<any>>;
  path: string;
  icon: Child;
  /** In the menu, such as "Facturas". */
  title: (lang: string) => string;
  /** Inside a sentence, such as "factura". */
  label: (lang: string) => string;
  onlySuperusers: boolean;
  /** Where it goes in the menu: the title of its plugin, or "Access" for users and roles. */
  group?: Text;
}

/** The classes of `Base` that a module exports. */
const exported = <T extends abstract new (...args: any[]) => unknown>(module: Record<string, unknown>, Base: T) =>
  [...new Set(Object.values(module))].filter((value): value is T => typeof value === "function" && value.prototype instanceof Base);

/** What the app exports plus the `ModelAdmin` of its plugins, except for the models that the app already manages. */
const withPlugins = (module: Record<string, unknown>, plugins: PluginParts[]): Record<string, unknown> => {
  const managed = new Set(exported(module, ModelAdmin).map((admin) => adminMetaOf(admin).model));
  const others = plugins.flatMap(({ admin = {} }) => exported(admin, ModelAdmin)).filter((admin) => !managed.has(adminMetaOf(admin).model));
  return { ...module, ...Object.fromEntries(others.map((admin, index) => [`plugin ${index}`, admin])) };
};

/** The title of the plugin of each model. It is by model, so one that the app manages itself stays in its group. */
const groupsOf = (plugins: PluginParts[]) =>
  new Map(plugins.flatMap(({ admin = {}, title }) => exported(admin, ModelAdmin).map((own) => [adminMetaOf(own).model, title] as const)));

/**
 * The admin of an app: finds its `ModelAdmin` and creates the menu, the lists, the forms and the pages to delete.
 * Extend it and export it from `src/admin.tsx` to change its title or its path.
 */
export class Admin {
  static meta: { title?: string; path?: string } = {};

  readonly title: string;
  readonly path: string;
  private readonly entries: Entry[];

  /** With what `src/admin.tsx` exports, and the plugins. */
  constructor(
    module: Record<string, unknown>,
    private readonly auth: Auth,
    plugins: PluginParts[] = [],
  ) {
    const { title = "Sprout", path = "/admin" } = metaOf<any>(this.constructor as typeof Admin, ["title", "path"]);
    if (!/^(\/[\w-]+)+$/.test(path)) throw new Error(`The path of the admin is "${path}", which is not like "/admin"`);
    this.title = title;
    this.path = path;
    this.entries = this.find(withPlugins(module, plugins), groupsOf(plugins));
  }

  /** The `Admin` that a module exports, or this one. */
  static in(module: Record<string, unknown>, auth: Settings["auth"], plugins: PluginParts[] = []): Admin {
    const [Own = Admin, other] = exported(module, Admin);
    if (other) throw new Error(`Only one class can extend Admin, not ${Own.name} and ${other.name}`);
    return new Own(module, auth!, plugins);
  }

  /** What someone can see in the menu. */
  entriesFor(view: View): Entry[] {
    return this.entries.filter((entry) => this.allows(view, entry, "view"));
  }

  get urls(): Hono {
    const urls = new Hono();
    // The only place that registers views, so none can forget who can enter the admin.
    const add = (path: string, view: typeof View, requires?: string, methods = ["GET", "POST"]) =>
      urls.on(methods, path, view.guarded(...[adminAccess, requires].filter((permission) => permission !== undefined)));

    add("/", this.homeView(), undefined, ["GET"]);
    for (const entry of this.entries) {
      const path = `/${entry.model.meta.table}`;
      const { List, New, Edit, Delete } = this.viewsOf(entry);
      add(path, List, this.requires(entry, "view"), ["GET"]);
      add(`${path}/new`, New, this.requires(entry, "create"));
      add(`${path}/:id{[0-9]+}`, Edit, this.requires(entry, "update"));
      if (this.canBeDeleted(entry)) add(`${path}/:id{[0-9]+}/delete`, Delete, this.requires(entry, "delete"));
    }
    return urls;
  }

  private find(module: Record<string, unknown>, groups: ReturnType<typeof groupsOf>): Entry[] {
    const { auth } = this;
    const found = exported(module, ModelAdmin);
    const own = found.filter((admin) => !(admin.prototype instanceof AuthAdmin));
    const internal = new Set<unknown>([auth.User, ...Object.values(authModels(auth.User))]);
    const models = new Map<unknown, string>();

    const entries = own.flatMap((admin): Entry[] => {
      const meta = adminMetaOf(admin);
      const { model } = meta;
      // Without a model it is a base for others.
      if (!model) return [];
      const { table } = model.meta;
      if (internal.has(model)) {
        const base = model === auth.User ? "UserAdmin" : model === Role ? "RoleAdmin" : null;
        throw new Error(
          base
            ? `${admin.name} manages "${table}", which decides what people can do. Extend ${base} instead of ModelAdmin`
            : `${admin.name} manages "${table}", which is only for Sprout`,
        );
      }
      if (models.has(model)) throw new Error(`${models.get(model)} and ${admin.name} manage the same model, "${table}"`);
      if (!auth.permissions.has(`${table}.view`)) {
        throw new Error(`${admin.name} manages "${table}", which is not in your models. Export it from src/models.ts`);
      }
      models.set(model, admin.name);
      return [{ ...this.entry(admin, model, meta, <ModelIcon />), group: groups.get(model) }];
    });

    const theOne = (Base: typeof UserAdmin | typeof RoleAdmin) => {
      const [Own = Base, other] = found.filter((admin) => admin.prototype instanceof Base);
      if (other) throw new Error(`Only one class can extend ${Base.name}, not ${Own.name} and ${other.name}`);
      return Own as typeof ModelAdmin;
    };
    const [Users, Roles] = [theOne(UserAdmin), theOne(RoleAdmin)];
    // The order in which a module exports is not the same in production.
    // The ones of the plugins go after the ones of the app, and each group stays together.
    const groupOf = ({ group = "" }: Entry) => textIn(group, "en");
    entries.sort((a, b) => groupOf(a).localeCompare(groupOf(b)) || a.title("en").localeCompare(b.title("en")));
    return [
      ...entries,
      this.entry(Users, auth.User as unknown as AnyModel, adminMetaOf(Users), <UsersIcon />),
      this.entry(Roles, Role as unknown as AnyModel, adminMetaOf(Roles), <RolesIcon />),
    ];
  }

  private entry(admin: typeof ModelAdmin, model: AnyModel, meta: Partial<AdminMeta<any>>, icon: Child): Entry {
    const { table, label = labelOf(table) } = model.meta;
    const people = model === (this.auth.User as unknown as AnyModel);
    const roles = model === (Role as unknown as AnyModel);
    return {
      ModelAdmin: admin,
      model,
      meta,
      icon,
      path: `${this.path}/${table}`,
      title: (lang) => textIn(meta.title ?? (people ? authMessages(lang).users : roles ? authMessages(lang).roles : label), lang),
      label: (lang) => (people ? authMessages(lang).user.toLowerCase() : roles ? authMessages(lang).role.toLowerCase() : nameOf(model.meta, lang)),
      onlySuperusers: admin.prototype instanceof AuthAdmin,
      group: people || roles ? (lang) => authMessages(lang).access : undefined,
    };
  }

  private requires({ model, onlySuperusers }: Entry, action: AdminAction): string {
    return onlySuperusers ? "superuser" : `${model.meta.table}.${action}`;
  }

  /** The same as `requires()`, to show only the buttons that work. */
  private allows(view: View, entry: Entry, action: AdminAction): boolean {
    if (action === "delete" && !this.canBeDeleted(entry)) return false;
    return entry.onlySuperusers ? (view.user?.superuser ?? false) : view.can(this.requires(entry, action));
  }

  /** Users are deactivated. */
  private canBeDeleted({ model }: Entry): boolean {
    return model !== (this.auth.User as unknown as AnyModel);
  }

  private homeView(): typeof View {
    const admin = this;
    return class HomeView extends View {
      static override meta = { styles: "sprout" as const };
      protected override site = admin.title;

      render(c: Context) {
        this.title = authMessages(this.lang).home;
        return admin.page(this, c, <Home admin={admin} view={this} auth={admin.auth} c={c} />);
      }
    };
  }

  private viewsOf(entry: Entry) {
    const admin = this;
    const { ModelAdmin, model, meta, path } = entry;
    const base = { model, styles: "sprout" as const };
    const isLong = (field: unknown) => field instanceof TextField.base && field.options.multiline;
    const visible = [...fieldsOf(model)].filter(([, f]) => !f.secret && !f.multiple && !isLong(f)).map(([name]) => name);

    class List extends ListView {
      static override meta: any = {
        ...base,
        columns: meta.columns ?? visible.slice(0, 6),
        search: meta.search,
        sort: meta.sort ?? "-id",
      };
      protected override site = admin.title;
      private readonly own = new ModelAdmin(this, admin.auth);

      protected override query(c: Context) {
        return this.own.query(c);
      }

      protected override link(record: { id: number }) {
        return admin.allows(this, entry, "update") ? `${path}/${record.id}` : undefined;
      }

      protected override async columns(c: Context) {
        return [...(await super.columns(c)), ...(await this.own.extraColumns(this.list.rows, c))];
      }

      protected override actions() {
        if (!admin.allows(this, entry, "create")) return null;
        return <Button href={`${path}/new`}>{authMessages(this.lang).newRecord(entry.label(this.lang))}</Button>;
      }

      override render(c: Context) {
        this.title = entry.title(this.lang);
        return admin.page(this, c, this.renderList(c));
      }
    }

    class New extends FormView {
      static override meta: any = { ...base, fields: [] };
      protected override site = admin.title;
      protected readonly own = new ModelAdmin(this, admin.auth);

      protected override createForm(c: Context, record?: Row<any>) {
        const messages = authMessages(this.lang);
        this.title = messages[record ? "editRecord" : "newRecord"](entry.label(this.lang));
        return this.own.createForm(c, record);
      }

      override success() {
        return path;
      }

      override render(c: Context) {
        return admin.page(this, c, this.renderForm());
      }
    }

    class Edit extends New {
      override record(c: Context): Promise<any> {
        return this.own.query(c).get(Number(c.req.param("id")));
      }

      override render(c: Context) {
        return admin.page(
          this,
          c,
          <>
            {this.renderForm()}
            {admin.allows(this, entry, "delete") && (
              <div class="max-w-lg border-t border-border pt-6">
                <Button href={`${c.req.path}/delete`} variant="outline">
                  {uiMessages(this.lang).delete}
                </Button>
              </div>
            )}
          </>,
        );
      }
    }

    class Delete extends DeleteView {
      static override meta: any = base;
      protected override site = admin.title;
      private readonly own = new ModelAdmin(this, admin.auth);

      override record(c: Context) {
        return this.own.query(c).get(Number(c.req.param("id")));
      }

      protected override delete(record: any, c: Context) {
        return this.own.delete(record, c);
      }

      override success() {
        return path;
      }

      override async render(c: Context) {
        this.title = uiMessages(this.lang).deleteTitle(entry.label(this.lang));
        this.warning = await this.own.deleteWarning(this.target);
        return admin.page(this, c, this.renderDelete(c));
      }
    }

    return { List, New, Edit, Delete };
  }

  private menu(view: View): LayoutItem[] {
    const items: LayoutItem[] = [{ href: this.path, label: authMessages(view.lang).home, icon: <HomeIcon /> }];
    const groups = new Map<string, LayoutLink[]>();
    for (const { path: href, title, icon, group, onlySuperusers } of this.entriesFor(view)) {
      const link = { href, label: title(view.lang), icon };
      if (!group) {
        items.push(link);
        continue;
      }
      const label = textIn(group, view.lang);
      const links = groups.get(label) ?? [];
      if (links.length === 0) items.push({ label, icon: onlySuperusers ? <AccessIcon /> : <PluginIcon />, items: links });
      groups.set(label, links);
      links.push(link);
    }
    return items;
  }

  /** Everything in the admin has the same menu. */
  private page(view: View, c: Context, content: Child) {
    const messages = authMessages(view.lang);
    return (
      <Layout
        brand={
          <a href={this.path} class={classes("flex min-w-0 items-center gap-2 rounded-md no-underline", focusRing)}>
            <Logo />
            <span class="grid min-w-0 leading-tight">
              <span class="truncate" translate="no">
                {this.title}
              </span>
              <span class="truncate text-xs font-normal text-muted-foreground">{messages.admin}</span>
            </span>
          </a>
        }
        lang={view.lang}
        path={c.req.path}
        items={this.menu(view)}
        footer={
          <>
            <div class="grid px-2" translate="no">
              <span class="truncate font-medium">{view.user?.name}</span>
              <span class="truncate text-muted-foreground">{view.user?.email}</span>
            </div>
            <Button href="/" variant="ghost" size="sm">
              {messages.viewSite}
            </Button>
            <form method="post" action="/logout" class="grid">
              <Button type="submit" variant="outline" size="sm">
                {messages.logout}
              </Button>
            </form>
          </>
        }
      >
        {content}
      </Layout>
    );
  }
}
