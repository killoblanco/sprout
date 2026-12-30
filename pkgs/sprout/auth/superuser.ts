import { hashPassword } from "better-auth/crypto";
import type { AnyModel } from "../models/table";
import { fieldsOf } from "../models/table";
import { authModels, userModelIn } from "./models";

export interface Statement {
  sql: string;
  params: string[];
}

/**
 * The SQL that creates a superuser, or makes one of the user with that email and changes the password.
 * It is SQL because `sprout createsuperuser` runs in Node, without the bindings of the Worker.
 */
export const superuserStatements = async (
  models: AnyModel[],
  input: { name: string; email: string; password: string },
): Promise<Statement[]> => {
  const User = userModelIn(models);
  if (!User) throw new Error("No model extends AuthUser");

  const valid = (name: string, value: string): string => {
    const result = fieldsOf(User).get(name)!.validator().safeParse(value);
    if (!result.success) throw new Error(`${name}: ${result.error.issues[0]!.message}`);
    return result.data as string;
  };
  const email = valid("email", input.email.trim());
  const name = valid("name", input.name.trim());
  if (input.password.length < 8 || input.password.length > 128) {
    throw new Error("The password must have between 8 and 128 characters");
  }

  const user = `"${User.meta.table}"`;
  const { Account, Session } = authModels(User);
  const [account, session] = [`"${Account.meta.table}"`, `"${Session.meta.table}"`];
  const id = `(SELECT "id" FROM ${user} WHERE "email" = ?)`;
  const now = String(Date.now());

  return [
    {
      sql:
        `INSERT INTO ${user} ("name", "email", "email_verified", "active", "superuser", "created_at", "updated_at") ` +
        `VALUES (?, ?, 0, 1, 1, ?, ?) ` +
        `ON CONFLICT ("email") DO UPDATE SET "active" = 1, "superuser" = 1, "updated_at" = excluded."updated_at"`,
      params: [name, email, now, now],
    },
    { sql: `DELETE FROM ${session} WHERE "user_id" = ${id}`, params: [email] },
    { sql: `DELETE FROM ${account} WHERE "provider_id" = 'credential' AND "user_id" = ${id}`, params: [email] },
    {
      sql:
        `INSERT INTO ${account} ("user_id", "account_id", "provider_id", "password", "created_at", "updated_at") ` +
        `SELECT "id", CAST("id" AS TEXT), 'credential', ?, ?, ? FROM ${user} WHERE "email" = ?`,
      params: [await hashPassword(input.password), now, now, email],
    },
  ];
};
