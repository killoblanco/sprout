import { count, eq, inArray } from "drizzle-orm";
import type { Context } from "hono";
import { z } from "zod";
import { ListField, PasswordField } from "../auth/fields";
import { authMessages } from "../auth/messages";
import { authModels, Role, type AuthUser } from "../auth/models";
import Form, { saveRecord } from "../forms/form";
import type { Row } from "../models";
import { database } from "../models/database";
import { tableOf } from "../models/table";
import { Badge, type Column } from "../ui";
import { ModelAdmin } from "./model-admin";

/** Who can enter and what they can do. Only for superusers, because from here someone could give themselves any permission. */
export abstract class AuthAdmin extends ModelAdmin {}

/** The fields of the user that people don't fill in, or that go at the end. */
const notAsked = new Set(["emailVerified", "image", "createdAt", "updatedAt", "active", "superuser"]);

/** Users are deactivated, not deleted. Extend it and export it from `src/admin.tsx` to change it. */
export class UserAdmin extends AuthAdmin {
  static override meta: typeof ModelAdmin.meta = { columns: ["name", "email"], search: ["name", "email"], sort: "name" };

  protected override get model() {
    return this.auth.User;
  }

  protected override get fields() {
    // The fields that the app adds are asked too.
    return super.fields.filter((name) => !notAsked.has(name));
  }

  override async extraColumns(users: Row<AuthUser>[]): Promise<Column<any>[]> {
    const messages = authMessages(this.view.lang);
    const links = tableOf(authModels(this.auth.User).UserRole);
    const db = await database();
    const [roles, assigned] = await Promise.all([
      Role.list(),
      db.select().from(links).where(inArray(links.userId!, users.map(({ id }) => id))),
    ]);
    const names = new Map(roles.map((role) => [role.id, role.name]));
    const rolesOf = Map.groupBy(assigned as { userId: number; roleId: number }[], ({ userId }) => userId);
    return [
      {
        header: messages.roles,
        cell: (user) => (
          <div class="flex flex-wrap gap-1">
            {user.superuser && <Badge>{messages.superuserBadge}</Badge>}
            {rolesOf.get(user.id)?.map(({ roleId }) => (
              <Badge variant="secondary">{names.get(roleId)}</Badge>
            ))}
          </div>
        ),
      },
      {
        header: messages.status,
        cell: (user) => <Badge variant="outline">{user.active ? messages.active : messages.inactive}</Badge>,
      },
    ];
  }

  override async createForm(c: Context, user?: Row<AuthUser> | null): Promise<Form> {
    const messages = authMessages(this.view.lang);
    const { UserRole } = authModels(this.auth.User);
    const [roles, links, limits] = await Promise.all([
      Role.list(),
      user ? UserRole.list({ userId: user.id }) : [],
      this.auth.passwordLimits(c),
    ]);

    return new Form<any, any>(this.auth.User, {
      fields: [...this.fields, "active", "superuser"],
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
      save: (values) => this.save(values, user ?? null, c),
    });
  }

  /** Also receives the `password`, null to keep it, and the ids of the `roles`. */
  override async save(sent: Record<string, unknown>, record: Row<AuthUser> | null, c: Context): Promise<Row<AuthUser>> {
    const { auth } = this;
    const { roles, password, ...values } = sent as { roles: string[]; password: string | null; [name: string]: unknown };

    if (record?.superuser && record.active && !(values.superuser && values.active)) {
      const superusers = await auth.User.list({ superuser: true, active: true });
      if (superusers.every(({ id }) => id === record.id)) {
        const message = authMessages(this.view.lang).lastSuperuser;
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
}

/** Extend it and export it from `src/admin.tsx` to change it. */
export class RoleAdmin extends AuthAdmin {
  static override meta: typeof ModelAdmin.meta = { columns: ["name"], search: ["name"], sort: "name" };

  protected override get model() {
    return Role;
  }

  override async extraColumns(roles: Row<Role>[]): Promise<Column<any>[]> {
    const messages = authMessages(this.view.lang);
    const links = tableOf(authModels(this.auth.User).UserRole);
    const db = await database();
    const totals = await db
      .select({ role: links.roleId!, total: count() })
      .from(links)
      .where(inArray(links.roleId!, roles.map(({ id }) => id)))
      .groupBy(links.roleId!);
    const usersOf = new Map(totals.map(({ role, total }) => [role, total]));
    return [
      {
        header: messages.permissions,
        numeric: true,
        // The ones of a model that no longer exists don't count.
        cell: (role) => role.permissions.filter((name: string) => this.auth.permissions.has(name)).length,
      },
      { header: messages.users, numeric: true, cell: (role) => usersOf.get(role.id) ?? 0 },
    ];
  }

  override createForm(c: Context): Form {
    const { lang } = this.view;
    const permissions = [...this.auth.permissions.values()].map(({ name, group, label }) => ({
      value: name,
      label: label(lang),
      group: group(lang),
    }));
    return new Form(Role, {
      fields: ["name", "permissions"],
      choices: { permissions },
      save: (values, record) => this.save(values, record ?? null, c),
    });
  }

  override async deleteWarning(role: Row<Role>): Promise<string | undefined> {
    const users = await authModels(this.auth.User).UserRole.count({ roleId: role.id });
    return users > 0 ? authMessages(this.view.lang).roleInUse(users) : undefined;
  }

  /** Takes it away from its users too, all or nothing. */
  override async delete(role: Row<Role>): Promise<void> {
    const links = tableOf(authModels(this.auth.User).UserRole);
    const roles = tableOf(Role);
    const db = await database();
    await db.batch([db.delete(links).where(eq(links.roleId!, role.id)), db.delete(roles).where(eq(roles.id!, role.id))]);
  }
}
