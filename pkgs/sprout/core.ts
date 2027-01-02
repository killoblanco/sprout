import { Hono, type Env } from "hono";
import { csrf } from "hono/csrf";
import { Admin } from "./admin/admin";
import Auth, { type AuthOptions } from "./auth/auth";
import { discover } from "./discover";
import { modelsIn } from "./models/registry";
import type { Plugin, PluginParts } from "./plugin";
import { setSettings, type Settings, type UiOptions } from "./settings";
import { stylesheetPath } from "./ui";
import { css, version } from "./ui/stylesheet";
import { LoginView, LogoutView } from "./views/login-view";

interface SproutOptions<E extends Env> {
  urls?: Hono<E>;
  /** Such as the blog: `[blog({ path: "/blog" })]`. */
  plugins?: readonly Plugin[];
  /** Time zone of the dates in the forms, such as "America/Bogota". */
  timeZone?: string;
  /** Language of the views that don't have one in their meta. */
  lang?: string;
  /** Only if they are not in `src/models.ts`, which Sprout loads by itself: `import * as models from "./other"`. */
  models?: Record<string, unknown>;
  /** The same for the `ModelAdmin` of `src/admin.tsx`. */
  admin?: Record<string, unknown>;
  /** Users, roles, `/login`, `/logout` and `/admin`. The options are the ones of Better Auth, and `{}` is enough. */
  auth?: AuthOptions;
  ui?: UiOptions;
}

class Sprout {
  init<E extends Env>(options: SproutOptions<E> = {}): Hono<E> {
    const { urls, plugins = [], timeZone = "UTC", lang = "en", auth, ui = {} } = options;
    const { models = discover("models"), admin = discover("admin") } = options;
    // Throws now if the time zone doesn't exist, instead of in the first form with a date.
    new Intl.DateTimeFormat("en", { timeZone });

    const known = modelsIn(models);
    const parts = plugins.map((plugin) => plugin({ models: known }));
    const app = new Hono<E>();
    const settings = { timeZone, lang, auth: auth ? new Auth(known, auth) : null, models: known, ui };

    app.use(async (c, next) => {
      setSettings(c, settings);
      await next();
    });
    if (settings.auth) this.mountAuthApi(app, settings.auth);
    app.use(csrf());
    this.mountStyles(app);
    if (urls) app.route("", urls);
    for (const plugin of parts) if (plugin.urls) app.route("", plugin.urls);
    if (settings.auth) {
      this.mountAuthViews(app);
      this.mountAdmin(app, admin, settings, parts);
    }

    return app;
  }

  /** Goes before the CSRF protection: Better Auth checks the origin itself, and some of its requests come from other sites. */
  private mountAuthApi<E extends Env>(app: Hono<E>, auth: Auth) {
    app.on(["GET", "POST"], `${auth.basePath}/*`, (c) => auth.handle(c));
  }

  private mountStyles<E extends Env>(app: Hono<E>) {
    app.get(stylesheetPath, (c) => {
      // Without its version, a browser could keep an old one forever.
      const cache = c.req.query("v") === version ? "public, max-age=31536000, immutable" : "no-cache";
      return c.body(css, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": cache });
    });
  }

  /** Goes after the urls of the app, which can replace these. */
  private mountAuthViews<E extends Env>(app: Hono<E>) {
    app.all("/login", LoginView.handler);
    app.all("/logout", LogoutView.handler);
  }

  /** Creates the admin from what `src/admin.tsx` and the plugins export. Override it for an app without one. */
  protected mountAdmin<E extends Env>(app: Hono<E>, module: Record<string, unknown>, settings: Settings, plugins: PluginParts[]) {
    const admin = Admin.in(module, settings.auth, plugins);
    app.route(admin.path, admin.urls);
  }
}

export default Sprout;
