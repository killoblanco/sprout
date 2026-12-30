import { BelongsTo, BooleanField, DateTimeField, IntegerField, TextField } from "../models/fields";
import Model from "../models/model";
import type { AnyModel } from "../models/table";
import type { ModelClass } from "../models/types";
import { EmailField, ListField } from "./fields";
import { authMessages } from "./messages";

const now = () => new Date();

/** Base of the user model of an app: `class User extends AuthUser { static meta = { table: "user" } }`. */
export abstract class AuthUser extends Model {
  name = new TextField({ min: 1, max: 100, label: (lang) => authMessages(lang).name });
  email = new EmailField({ unique: true, label: (lang) => authMessages(lang).email });
  emailVerified = new BooleanField({ default: false });
  image = new TextField({ null: true });
  /** Users are deactivated instead of deleted. */
  active = new BooleanField({ default: true, label: (lang) => authMessages(lang).active });
  /** Has every permission, and is the only one that edits users and roles. */
  superuser = new BooleanField({ default: false, label: (lang) => authMessages(lang).superuser });
  createdAt = new DateTimeField({ default: now });
  updatedAt = new DateTimeField({ default: now });

  override toString() {
    return this.name;
  }
}

export type UserModel = ModelClass<AuthUser> & typeof AuthUser;

export class Role extends Model {
  static meta = { table: "role" };

  name = new TextField({ unique: true, min: 1, max: 50, label: (lang) => authMessages(lang).name });
  /** Names such as `invoice.view`. The ones that no longer exist are ignored. */
  permissions = new ListField({ default: () => [], label: (lang) => authMessages(lang).permissions });

  override toString() {
    return this.name;
  }
}

/** The tables that Better Auth needs, with its names, and the ones of the roles. They depend on the user model of the app. */
const define = (User: ModelClass<AuthUser>) => {
  class Session extends Model {
    static meta = { table: "session" };
    user = new BelongsTo(() => User);
    token = new TextField({ unique: true });
    expiresAt = new DateTimeField();
    ipAddress = new TextField({ null: true });
    userAgent = new TextField({ null: true });
    createdAt = new DateTimeField({ default: now });
    updatedAt = new DateTimeField({ default: now });
  }

  class Account extends Model {
    static meta = { table: "account" };
    user = new BelongsTo(() => User);
    accountId = new TextField();
    providerId = new TextField();
    accessToken = new TextField({ null: true });
    refreshToken = new TextField({ null: true });
    idToken = new TextField({ null: true });
    accessTokenExpiresAt = new DateTimeField({ null: true });
    refreshTokenExpiresAt = new DateTimeField({ null: true });
    scope = new TextField({ null: true });
    /** Hashed. */
    password = new TextField({ null: true });
    createdAt = new DateTimeField({ default: now });
    updatedAt = new DateTimeField({ default: now });
  }

  class Verification extends Model {
    static meta = { table: "verification" };
    identifier = new TextField();
    value = new TextField();
    expiresAt = new DateTimeField();
    createdAt = new DateTimeField({ default: now });
    updatedAt = new DateTimeField({ default: now });
  }

  class RateLimit extends Model {
    static meta = { table: "rate_limit" };
    key = new TextField({ unique: true });
    count = new IntegerField();
    lastRequest = new IntegerField();
  }

  class UserRole extends Model {
    static meta = { table: "user_role" };
    user = new BelongsTo(() => User);
    role = new BelongsTo(() => Role);
  }

  return { Session, Account, Verification, RateLimit, Role, UserRole };
};

const cache = new WeakMap<ModelClass<AuthUser>, ReturnType<typeof define>>();

export const authModels = (User: ModelClass<AuthUser>) => {
  const models = cache.get(User) ?? define(User);
  cache.set(User, models);
  return models;
};

/** The user model of an app, if it has one. */
export const userModelIn = (models: AnyModel[]): UserModel | undefined => {
  const [User, other] = models.filter((model) => model.prototype instanceof AuthUser);
  if (other) throw new Error(`Only one model can extend AuthUser, not ${User!.meta.table} and ${other.meta.table}`);
  return User as unknown as UserModel | undefined;
};
