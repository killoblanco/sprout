import type { BetterAuthOptions } from "better-auth";
import type { Context } from "hono";
import { bindings, database } from "../models/database";
import { tableOf, type AnyModel } from "../models/table";
import type { Row } from "../models/types";
import { authModels, userModelIn, type AuthUser, type UserModel } from "./models";
import { permissionsOf, type Permission } from "./permissions";

/** Options of Better Auth, apart from the ones that Sprout decides. Plugins and providers would need more tables. */
export type AuthOptions = Omit<BetterAuthOptions, "database" | "secret" | "plugins" | "socialProviders">;

/** Who makes a request, and what their roles allow. */
export interface Access {
  user: Row<AuthUser>;
  permissions: ReadonlySet<string>;
}

const copyCookies = (c: Context, headers: Headers) => {
  for (const cookie of headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
};

/** Better Auth says who someone is, and the roles what they can do. */
class Auth {
  readonly User: UserModel;
  readonly permissions: ReadonlyMap<string, Permission>;
  readonly basePath: string;
  private server?: { origin: string; auth: any };

  constructor(
    models: AnyModel[],
    private readonly options: AuthOptions,
  ) {
    const User = userModelIn(models);
    if (!User) throw new Error("Authentication needs a model that extends AuthUser. Export it from your models and pass them to init()");
    this.User = User;

    const internal = new Set<AnyModel>(Object.values(authModels(User)));
    this.permissions = permissionsOf(models.filter((model) => !internal.has(model)));
    this.basePath = options.basePath ?? "/api/auth";
  }

  async handle(c: Context): Promise<Response> {
    return (await this.betterAuth(c)).handler(c.req.raw);
  }

  /** Who makes the request. It is read from the database every time, so a change of roles is immediate. */
  async access(c: Context): Promise<Access | null> {
    if (!c.req.header("Cookie")) return null;

    const { api } = await this.betterAuth(c);
    const { headers, response } = await api.getSession({ headers: c.req.raw.headers, returnHeaders: true });
    copyCookies(c, headers);
    if (!response) return null;

    // Better Auth returns the ids as text.
    const userId = Number(response.user.id);
    const { UserRole } = authModels(this.User);
    const [user, links] = await Promise.all([this.User.get(userId), UserRole.with("role").list({ userId })]);
    if (!user?.active) return null;
    return { user, permissions: new Set(links.flatMap(({ role }) => role.permissions)) };
  }

  can(access: Access | null, permission: string): boolean {
    if (!this.permissions.has(permission)) throw new Error(`The permission "${permission}" doesn't exist`);
    return access !== null && (access.user.superuser || access.permissions.has(permission));
  }

  async signIn(c: Context, email: string, password: string): Promise<"ok" | "invalid" | "limited"> {
    // Not `api.signInEmail()`: only the requests have the limit of attempts.
    const response = await this.post(c, "/sign-in/email", { email, password });
    if (response.status === 429) return "limited";
    if (response.status === 400 || response.status === 401) return "invalid";
    if (!response.ok) throw new Error(`Better Auth answered ${response.status}: ${await response.text()}`);

    const { user } = (await response.json()) as { user: { id: string } };
    if (!(await this.User.get(Number(user.id)))?.active) return "invalid";
    copyCookies(c, response.headers);
    return "ok";
  }

  async signOut(c: Context): Promise<void> {
    copyCookies(c, (await this.post(c, "/sign-out", {})).headers);
  }

  async passwordLimits(c: Context): Promise<{ min: number; max: number }> {
    const { config } = (await (await this.betterAuth(c)).$context).password;
    return { min: config.minPasswordLength, max: config.maxPasswordLength };
  }

  async setPassword(c: Context, user: Row<AuthUser>, plain: string): Promise<void> {
    const { Account } = authModels(this.User);
    const password: string = await (await (await this.betterAuth(c)).$context).password.hash(plain);

    const [account] = await Account.list({ userId: user.id, providerId: "credential" });
    if (!account) {
      await Account.create({ userId: user.id, accountId: String(user.id), providerId: "credential", password });
      return;
    }
    Object.assign(account, { password, updatedAt: new Date() });
    await account.save();
  }

  /** Logs a user out of every device. */
  async endSessions(c: Context, user: Row<AuthUser>): Promise<void> {
    await (await (await this.betterAuth(c)).$context).internalAdapter.deleteUserSessions(String(user.id));
  }

  private async post(c: Context, path: string, body: object): Promise<Response> {
    const headers = new Headers(c.req.raw.headers);
    headers.delete("Content-Length");
    headers.set("Content-Type", "application/json");
    const url = new URL(this.basePath + path, c.req.url);
    return (await this.betterAuth(c)).handler(new Request(url, { method: "POST", headers, body: JSON.stringify(body) }));
  }

  /** The origin decides whether the cookies are secure and which requests are foreign, so each one has its instance. */
  private async betterAuth(c: Context): Promise<any> {
    const { origin } = new URL(c.req.url);
    if (this.server?.origin === origin) return this.server.auth;

    const { BETTER_AUTH_SECRET: secret } = await bindings();
    if (typeof secret !== "string" || secret.length < 32) {
      throw new Error("Authentication needs a secret binding named BETTER_AUTH_SECRET, with at least 32 characters");
    }

    // Dynamic, so the apps without authentication don't load it.
    const [{ betterAuth }, { drizzleAdapter }] = await Promise.all([
      import("better-auth/minimal"),
      import("better-auth/adapters/drizzle"),
    ]);
    const { options, User } = this;
    const { Session, Account, Verification, RateLimit } = authModels(User);
    const auth = betterAuth({
      baseURL: origin,
      ...options,
      secret,
      database: drizzleAdapter(await database(), {
        provider: "sqlite",
        schema: {
          user: tableOf(User),
          session: tableOf(Session),
          account: tableOf(Account),
          verification: tableOf(Verification),
          rateLimit: tableOf(RateLimit),
        },
      }),
      emailAndPassword: { enabled: true, disableSignUp: true, ...options.emailAndPassword },
      // In memory, each instance of the Worker would have its own count.
      rateLimit: { enabled: true, storage: "database", ...options.rateLimit },
      advanced: {
        // Explicit, because Better Auth stops checking the origin when NODE_ENV or TEST say it is a test.
        disableOriginCheck: false,
        ...options.advanced,
        ipAddress: { ipAddressHeaders: ["cf-connecting-ip"], ...options.advanced?.ipAddress },
        database: { ...options.advanced?.database, generateId: "serial" },
      },
    });
    this.server = { origin, auth };
    return auth;
  }
}

export default Auth;
