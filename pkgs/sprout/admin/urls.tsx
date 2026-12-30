import { Hono, type Context } from "hono";
import type { Child } from "hono/jsx";
import { z } from "zod";
import { ListField, PasswordField } from "../auth/fields";
import { authMessages } from "../auth/messages";
import { authModels, Role, type AuthUser } from "../auth/models";
import Form, { labelOf, saveRecord } from "../forms/form";
import type { Row } from "../models";
import { fieldsOf } from "../models/table";
import { settingsOf } from "../settings";
import { Badge, Button, DataTable, Layout, Logo } from "../ui";
import { classes, focusRing } from "../ui/components/props";
import type { ViewMeta } from "../views/meta";
import FormView from "../views/form-view";
import { View } from "../views/view";
import { HomeIcon, RolesIcon, UsersIcon } from "./icons";
import { summaryOf } from "./summary";

const link = "font-medium underline-offset-4 hover:underline";

/** Everything in the admin has the same menu. */
const page = (view: View, c: Context, content: Child) => {
  const messages = authMessages(view.lang);
  return (
    <Layout
      brand={
        <a href="/admin" class={classes("flex min-w-0 items-center gap-2 rounded-md no-underline", focusRing)}>
          <Logo />
          <span class="grid min-w-0 leading-tight">
            <span class="truncate" translate="no">
              Sprout
            </span>
            <span class="truncate text-xs font-normal text-muted-foreground">{messages.admin}</span>
          </span>
        </a>
      }
      lang={view.lang}
      path={c.req.path}
      items={[
        { href: "/admin", label: messages.home, icon: <HomeIcon /> },
        { href: "/admin/users", label: messages.users, icon: <UsersIcon /> },
        { href: "/admin/roles", label: messages.roles, icon: <RolesIcon /> },
      ]}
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
};

const Heading = ({ title, help, children }: { title: string; help?: string; children?: Child }) => (
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="grid min-w-0 gap-1">
      <h1 class="text-2xl font-semibold text-balance break-words">{title}</h1>
      {help && <p class="text-sm break-words text-muted-foreground">{help}</p>}
    </div>
    {children}
  </div>
);

class AdminView extends View {
  static override meta: ViewMeta = { requires: "superuser", styles: "sprout" };
}

interface StatProps {
  label: string;
  value: number;
  help: string;
  lang: string;
  href?: string;
}

const Stat = ({ label, value, help, lang, href }: StatProps) => {
  const look = "grid content-start gap-1 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm";
  const content = (
    <>
      <span class="text-sm text-muted-foreground">{label}</span>
      <span class="text-3xl font-semibold tabular-nums">{new Intl.NumberFormat(lang).format(value)}</span>
      <span class="text-sm text-muted-foreground">{help}</span>
    </>
  );
  if (!href) return <div class={look}>{content}</div>;
  return (
    <a href={href} class={classes(look, focusRing, "touch-manipulation no-underline hover:border-ring")}>
      {content}
    </a>
  );
};

const Section = ({ title, children }: { title: string; children?: Child }) => (
  <section class="grid min-w-0 grid-cols-1 content-start gap-3">
    <h2 class="text-lg font-semibold text-balance">{title}</h2>
    {children}
  </section>
);

const Pending = ({ name, problem, action, href }: { name: string; problem: string; action: string; href: string }) => (
  <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
    <div class="grid min-w-0 text-sm">
      <span class="font-medium break-words" translate="no">
        {name}
      </span>
      <span class="text-muted-foreground">{problem}</span>
    </div>
    {/* The name too, because out of the list "Assign a role" doesn't say to whom. */}
    <Button href={href} variant="outline" size="sm">
      {action}
      <span class="sr-only">: {name}</span>
    </Button>
  </li>
);

class HomeView extends AdminView {
  async render(c: Context) {
    const { lang } = this;
    const messages = authMessages(lang);
    this.title = messages.home;
    const summary = await summaryOf(this.auth!);
    const { roles, emptyRoles, unassigned, unassignedTotal, records } = summary;
    const more = unassignedTotal - unassigned.length;
    const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: settingsOf(c).timeZone });

    return page(
      this,
      c,
      <>
        <Heading title={this.title} help={messages.welcome(this.user!.name)}>
          <Button href="/admin/users/new">{messages.newUser}</Button>
        </Heading>

        <div class="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat
            lang={lang}
            label={messages.activeUsers}
            value={summary.active}
            help={messages.ofTotal(summary.total)}
            href="/admin/users"
          />
          <Stat lang={lang} label={messages.online} value={summary.online} help={messages.onlineHelp} />
          <Stat lang={lang} label={messages.superusers} value={summary.superusers} help={messages.superusersHelp} />
          <Stat lang={lang} label={messages.roles} value={roles.length} help={messages.rolesHelp} href="/admin/roles" />
        </div>

        {(roles.length === 0 || unassignedTotal > 0 || emptyRoles.length > 0) && (
          <Section title={messages.toReview}>
            <ul class="divide-y divide-border rounded-lg border border-border bg-card text-card-foreground">
              {roles.length === 0 && (
                <Pending name={messages.roles} problem={messages.noRoles} action={messages.newRole} href="/admin/roles/new" />
              )}
              {emptyRoles.map((role) => (
                <Pending
                  name={role.name}
                  problem={messages.emptyRole}
                  action={messages.choosePermissions}
                  href={`/admin/roles/${role.id}`}
                />
              ))}
              {unassigned.map((user) => (
                <Pending
                  name={user.name}
                  problem={messages.withoutRole}
                  action={messages.assign}
                  href={`/admin/users/${user.id}`}
                />
              ))}
              {more > 0 && (
                <li class="px-4 py-3 text-sm">
                  <a href="/admin/users" class={link}>
                    {messages.moreWithoutRole(more)}
                  </a>
                </li>
              )}
            </ul>
          </Section>
        )}

        <div class="grid min-w-0 gap-6 xl:grid-cols-3">
          <div class="min-w-0 xl:col-span-2">
            <Section title={messages.latestUsers}>
              <DataTable
                rows={summary.latest}
                columns={[
                  {
                    header: messages.name,
                    cell: (user) => (
                      <a href={`/admin/users/${user.id}`} class={link} translate="no">
                        {user.name}
                      </a>
                    ),
                  },
                  { header: messages.email, cell: (user) => <span translate="no">{user.email}</span> },
                  {
                    header: messages.created,
                    numeric: true,
                    cell: (user) => <time datetime={user.createdAt.toISOString()}>{date.format(user.createdAt)}</time>,
                  },
                ]}
              />
            </Section>
          </div>
          {records.length > 0 && (
            <Section title={messages.records}>
              <DataTable
                rows={records}
                columns={[
                  { header: messages.model, cell: ({ model }) => model.meta.label ?? labelOf(model.meta.table) },
                  { header: messages.records, numeric: true, cell: ({ count }) => new Intl.NumberFormat(lang).format(count) },
                ]}
              />
            </Section>
          )}
        </div>
      </>,
    );
  }
}

// ponytail: lists every record; the admin of the other models will bring pages and search
class UsersView extends AdminView {
  async render(c: Context) {
    const messages = authMessages(this.lang);
    this.title = messages.users;
    const { UserRole } = authModels(this.auth!.User);
    const [users, links] = await Promise.all([this.auth!.User.list(), UserRole.with("role").list()]);
    const rolesOf = Map.groupBy(links, (userRole) => userRole.userId);

    return page(
      this,
      c,
      <>
        <Heading title={this.title}>
          <Button href="/admin/users/new">{messages.newUser}</Button>
        </Heading>
        <DataTable
          rows={users}
          columns={[
            {
              header: messages.name,
              cell: (user) => (
                <a href={`/admin/users/${user.id}`} class={link}>
                  {user.name}
                </a>
              ),
            },
            { header: messages.email, cell: (user) => <span translate="no">{user.email}</span> },
            {
              header: messages.roles,
              cell: (user) => (
                <div class="flex flex-wrap gap-1">
                  {user.superuser && <Badge>{messages.superuserBadge}</Badge>}
                  {(rolesOf.get(user.id) ?? []).map(({ role }) => (
                    <Badge variant="secondary">{role.name}</Badge>
                  ))}
                </div>
              ),
            },
            {
              header: messages.status,
              cell: (user) => <Badge variant="outline">{user.active ? messages.active : messages.inactive}</Badge>,
            },
          ]}
        />
      </>,
    );
  }
}

class RolesView extends AdminView {
  async render(c: Context) {
    const messages = authMessages(this.lang);
    this.title = messages.roles;
    const { permissions, User } = this.auth!;
    const [roles, links] = await Promise.all([Role.list(), authModels(User).UserRole.list()]);
    const usersOf = Map.groupBy(links, (userRole) => userRole.roleId);

    return page(
      this,
      c,
      <>
        <Heading title={this.title}>
          <Button href="/admin/roles/new">{messages.newRole}</Button>
        </Heading>
        <DataTable
          rows={roles}
          empty={messages.noRoles}
          columns={[
            {
              header: messages.name,
              cell: (role) => (
                <a href={`/admin/roles/${role.id}`} class={link}>
                  {role.name}
                </a>
              ),
            },
            {
              header: messages.permissions,
              numeric: true,
              // The ones of a model that no longer exists don't count.
              cell: (role) => role.permissions.filter((name) => permissions.has(name)).length,
            },
            { header: messages.users, numeric: true, cell: (role) => usersOf.get(role.id)?.length ?? 0 },
          ]}
        />
      </>,
    );
  }
}

class AdminFormView extends FormView {
  static override meta: any = { requires: "superuser", styles: "sprout" };

  override render(c: Context) {
    return page(this, c, this.renderForm());
  }
}

class NewRoleView extends AdminFormView {
  protected override createForm() {
    this.title = authMessages(this.lang)[this.record ? "editRole" : "newRole"];
    const permissions = [...this.auth!.permissions.values()].map(({ name, model, label }) => ({
      value: name,
      label: label(this.lang),
      group: model.meta.label ?? labelOf(model.meta.table),
    }));
    return new Form(Role, { fields: ["name", "permissions"], choices: { permissions } });
  }

  override success() {
    return "/admin/roles";
  }
}

class EditRoleView extends NewRoleView {
  override record(c: Context) {
    return Role.get(Number(c.req.param("id")));
  }
}

/** The fields of the user that people don't fill in, or that go at the end. */
const notAsked = new Set(["emailVerified", "image", "createdAt", "updatedAt", "active", "superuser"]);

class NewUserView extends AdminFormView {
  protected override async createForm(c: Context, user?: Row<AuthUser> | null) {
    const auth = this.auth!;
    const messages = authMessages(this.lang);
    this.title = messages[user ? "editUser" : "newUser"];

    const { UserRole } = authModels(auth.User);
    const [roles, links, limits] = await Promise.all([
      Role.list(),
      user ? UserRole.list({ userId: user.id }) : [],
      auth.passwordLimits(c),
    ]);

    return new Form<any, any>(auth.User, {
      // The fields that the app adds are asked too.
      fields: [...[...fieldsOf(auth.User).keys()].filter((name) => !notAsked.has(name)), "active", "superuser"],
      extra: {
        password: new PasswordField.base({
          ...limits,
          null: Boolean(user),
          label: messages.password,
          help: user ? messages.keepPassword : undefined,
        }),
        roles: new ListField.base({ label: messages.roles, default: links.map((link) => String(link.roleId)) }),
      },
      choices: { roles: roles.map((role) => ({ value: String(role.id), label: role.name })) },
      save: (values, record) => this.save(c, values, record as unknown as Row<AuthUser> | null),
    });
  }

  private async save(c: Context, sent: Record<string, unknown>, record?: Row<AuthUser> | null): Promise<Row<AuthUser>> {
    const auth = this.auth!;
    const { roles, password, ...values } = sent as { roles: string[]; password: string | null; [name: string]: unknown };

    if (record?.superuser && record.active && !(values.superuser && values.active)) {
      const superusers = await auth.User.list({ superuser: true, active: true });
      if (superusers.every(({ id }) => id === record.id)) {
        const message = authMessages(this.lang).lastSuperuser;
        throw new z.ZodError([{ code: "custom", path: ["superuser"], message, input: undefined }]);
      }
    }

    if (record) values.updatedAt = new Date();
    const user = (await saveRecord(auth.User, values, record)) as Row<AuthUser>;

    const { UserRole } = authModels(auth.User);
    const links = await UserRole.list({ userId: user.id });
    for (const link of links) if (!roles.includes(String(link.roleId))) await link.delete();
    for (const roleId of new Set(roles.map(Number))) {
      if (!links.some((link) => link.roleId === roleId)) await UserRole.create({ userId: user.id, roleId });
    }

    if (password) await auth.setPassword(c, user, password);
    if (record && (password || !user.active)) await auth.endSessions(c, user);
    return user;
  }

  override success() {
    return "/admin/users";
  }
}

class EditUserView extends NewUserView {
  override record(c: Context) {
    return this.auth!.User.get<AuthUser>(Number(c.req.param("id")));
  }
}

/** The first part of the admin: who can enter, and what they can do. */
export const adminUrls = new Hono()
  .get("/", HomeView.handler)
  .get("/users", UsersView.handler)
  .all("/users/new", NewUserView.handler)
  .all("/users/:id", EditUserView.handler)
  .get("/roles", RolesView.handler)
  .all("/roles/new", NewRoleView.handler)
  .all("/roles/:id", EditRoleView.handler);
