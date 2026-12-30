import { Hono, type Env } from "hono";
import { csrf } from "hono/csrf";
import { adminUrls } from "./admin/urls";
import Auth, { type AuthOptions } from "./auth/auth";
import { modelsIn } from "./models/registry";
import { setSettings, type UiOptions } from "./settings";
import { stylesheetPath } from "./ui";
import { css, version } from "./ui/stylesheet";
import { LoginView, LogoutView } from "./views/login-view";

interface SproutOptions<E extends Env> {
  urls?: Hono<E>;
  /** Time zone of the dates in the forms, such as "America/Bogota". */
  timeZone?: string;
  /** Language of the views that don't have one in their meta. */
  lang?: string;
  /** What the module of the models exports: `import * as models from "./models"`. Needed for `auth`. */
  models?: Record<string, unknown>;
  /** Users, roles, `/login`, `/logout` and `/admin`. The options are the ones of Better Auth, and `{}` is enough. */
  auth?: AuthOptions;
  ui?: UiOptions;
}

class Sprout {
  init<E extends Env>({ urls, timeZone = "UTC", lang = "en", models = {}, auth, ui = {} }: SproutOptions<E> = {}): Hono<E> {
    // Throws now if the time zone doesn't exist, instead of in the first form with a date.
    new Intl.DateTimeFormat("en", { timeZone });

    const app = new Hono<E>();
    const settings = { timeZone, lang, auth: auth ? new Auth(modelsIn(models), auth) : null, ui };

    app.use(async (c, next) => {
      setSettings(c, settings);
      await next();
    });
    // Before the CSRF protection: Better Auth checks the origin itself, and some of its requests come from other sites.
    if (settings.auth) app.on(["GET", "POST"], `${settings.auth.basePath}/*`, (c) => settings.auth!.handle(c));
    app.use(csrf());
    app.get(stylesheetPath, (c) => {
      // Without its version, a browser could keep an old one forever.
      const cache = c.req.query("v") === version ? "public, max-age=31536000, immutable" : "no-cache";
      return c.body(css, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": cache });
    });
    if (urls) app.route("", urls);
    // After the ones of the app, which can replace them.
    if (settings.auth) {
      app.all("/login", LoginView.handler);
      app.all("/logout", LogoutView.handler);
      app.route("/admin", adminUrls);
    }

    return app;
  }
}

export default Sprout;
