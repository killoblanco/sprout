import type { Context } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { authMessages } from "../auth/messages";
import type { ViewMeta } from "./meta";
import { View } from "./view";

/** Where to go after logging in. Only inside the app, so a link can't use the login to send people elsewhere. */
const nextUrl = (c: Context): string => {
  const { origin } = new URL(c.req.url);
  const next = c.req.query("next") ?? "/";
  const url = URL.canParse(next, origin) ? new URL(next, origin) : null;
  // The whole URL, because a path such as `//example.com` would be another site.
  return url?.origin === origin ? url.href : `${origin}/`;
};

/**
 * Asks for the email and the password. `init()` puts it in `/login`; to change its HTML, extend it,
 * override `render()` and register it in the same path. Frontends in JavaScript can use `/api/auth`.
 */
export class LoginView extends View {
  static override meta: ViewMeta = { requires: "public" };

  email = "";
  error = "";

  render(_c: Context): JSX.Element | Promise<JSX.Element> {
    const messages = authMessages(this.lang);
    this.title = messages.login;

    return (
      <>
        <h1>{messages.login}</h1>
        <form method="post">
          {this.error && <p role="alert">{this.error}</p>}
          <p>
            <label for="email">{messages.email}</label>{" "}
            <input id="email" name="email" type="email" autocomplete="username" value={this.email} required />
          </p>
          <p>
            <label for="password">{messages.password}</label>{" "}
            <input id="password" name="password" type="password" autocomplete="current-password" required />
          </p>
          <button type="submit">{messages.login}</button>
        </form>
      </>
    );
  }

  override async respond(c: Context): Promise<Response> {
    if (!this.auth) throw new Error("LoginView needs auth in init()");
    if (c.req.method !== "POST") return this.user ? c.redirect(nextUrl(c), 303) : this.page(c);

    const { email, password } = await c.req.parseBody();
    this.email = typeof email === "string" ? email.trim() : "";
    const result = await this.auth.signIn(c, this.email, typeof password === "string" ? password : "");
    if (result === "ok") return c.redirect(nextUrl(c), 303);

    const messages = authMessages(this.lang);
    this.error = result === "limited" ? messages.tooManyAttempts : messages.invalidLogin;
    return this.page(c, result === "limited" ? 429 : 401);
  }
}

/** Asks for confirmation with GET and logs out with POST, so a link or an image can't do it. */
export class LogoutView extends View {
  static override meta: ViewMeta = { requires: "public" };

  render(_c: Context): JSX.Element | Promise<JSX.Element> {
    const { logout } = authMessages(this.lang);
    this.title = logout;
    return (
      <form method="post">
        <button type="submit">{logout}</button>
      </form>
    );
  }

  override async respond(c: Context): Promise<Response> {
    if (!this.auth) throw new Error("LogoutView needs auth in init()");
    if (c.req.method !== "POST") return this.page(c);

    await this.auth.signOut(c);
    return c.redirect("/login", 303);
  }
}
