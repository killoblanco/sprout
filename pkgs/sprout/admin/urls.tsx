import { Hono, type Context } from "hono";
import type { Child } from "hono/jsx";
import { z } from "zod";
import { ListField, PasswordField } from "../auth/fields";
import { authMessages } from "../auth/messages";
import { authModels, Role, type AuthUser } from "../auth/models";
import Form, { labelOf, saveRecord } from "../forms/form";
import type { Row } from "../models";
import { fieldsOf } from "../models/table";
import type { ViewMeta } from "../views/meta";
import FormView from "../views/form-view";
import { View } from "../views/view";

const Page = ({ lang, children }: { lang: string; children?: Child }) => {
  const messages = authMessages(lang);
  return (
    <>
      <nav>
        <a href="/admin">{messages.admin}</a> · <a href="/admin/users">{messages.users}</a> ·{" "}
        <a href="/admin/roles">{messages.roles}</a> · <a href="/logout">{messages.logout}</a>
      </nav>
      {children}
    </>
  );
};

class AdminView extends View {
  static override meta: ViewMeta = { requires: "superuser" };
}

class HomeView extends AdminView {
  render() {
    this.title = authMessages(this.lang).admin;
    return (
      <Page lang={this.lang}>
        <h1>{this.title}</h1>
      </Page>
    );
  }
}

// ponytail: lists every record; the admin of the other models will bring pages and search
class UsersView extends AdminView {
  async render() {
    const messages = authMessages(this.lang);
    this.title = messages.users;
    const { UserRole } = authModels(this.auth!.User);
    const [users, links] = await Promise.all([this.auth!.User.list(), UserRole.with("role").list()]);
    const rolesOf = Map.groupBy(links, (link) => link.userId);

    return (
      <Page lang={this.lang}>
        <h1>{this.title}</h1>
        <a href="/admin/users/new">{messages.newUser}</a>
        <table>
          <thead>
            <tr>
              <th>{messages.name}</th>
              <th>{messages.email}</th>
              <th>{messages.roles}</th>
              <th>{messages.active}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr>
                <td>
                  <a href={`/admin/users/${user.id}`}>{user.name}</a>
                </td>
                <td>{user.email}</td>
                <td>{user.superuser ? "★" : (rolesOf.get(user.id) ?? []).map(({ role }) => role.name).join(", ")}</td>
                <td>{user.active ? "✓" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Page>
    );
  }
}

class RolesView extends AdminView {
  async render() {
    const messages = authMessages(this.lang);
    this.title = messages.roles;
    const roles = await Role.list();

    return (
      <Page lang={this.lang}>
        <h1>{this.title}</h1>
        <a href="/admin/roles/new">{messages.newRole}</a>
        <ul>
          {roles.map((role) => (
            <li>
              <a href={`/admin/roles/${role.id}`}>{role.name}</a>
            </li>
          ))}
        </ul>
      </Page>
    );
  }
}

class AdminFormView extends FormView {
  static override meta: any = { requires: "superuser" };

  override async render(c: Context) {
    return <Page lang={this.lang}>{await super.render(c)}</Page>;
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
