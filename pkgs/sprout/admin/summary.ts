import { and, desc, eq, gt, notExists } from "drizzle-orm";
import type Auth from "../auth/auth";
import { authModels, Role, type AuthUser } from "../auth/models";
import { database } from "../models/database";
import { tableOf } from "../models/table";
import type { Row } from "../models/types";

type User = Pick<Row<AuthUser>, "id" | "name" | "email" | "superuser" | "active" | "createdAt">;

/** What superusers see in the home of the admin. It asks for totals, instead of loading every user. */
export const summaryOf = async (auth: Auth) => {
  const db: any = await database();
  const { Session, UserRole } = authModels(auth.User);
  const [users, sessions, links] = [tableOf(auth.User), tableOf(Session), tableOf(UserRole)];

  const withoutRoles = and(
    eq(users.active!, true),
    eq(users.superuser!, false),
    notExists(db.select().from(links).where(eq(links.userId!, users.id!))),
  );
  const isOpen = gt(sessions.expiresAt!, new Date());

  const [total, active, superusers, online, unassigned, unassignedTotal, latest, roles] = await Promise.all([
    db.$count(users) as Promise<number>,
    db.$count(users, eq(users.active!, true)) as Promise<number>,
    db.$count(users, and(eq(users.active!, true), eq(users.superuser!, true))) as Promise<number>,
    db.selectDistinct({ id: sessions.userId! }).from(sessions).where(isOpen) as Promise<unknown[]>,
    db.select().from(users).where(withoutRoles).orderBy(desc(users.id!)).limit(5) as Promise<User[]>,
    db.$count(users, withoutRoles) as Promise<number>,
    db.select().from(users).orderBy(desc(users.id!)).limit(5) as Promise<User[]>,
    Role.list(),
  ]);

  const emptyRoles = roles.filter((role) => !role.permissions.some((name) => auth.permissions.has(name)));
  return { total, active, superusers, online: online.length, unassigned, unassignedTotal, latest, roles, emptyRoles };
};
