import type { Context } from "hono";
import type { PropsWithChildren } from "hono/jsx";
import type { JSX } from "hono/jsx/jsx-runtime";
import { authMessages } from "../auth/messages";
import { Alert, Button, Card, CardTitle, Input, Label, Logo } from "../ui";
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

const Centered = ({ children }: PropsWithChildren) => (
  <main class="grid min-h-dvh place-items-center bg-muted p-4 dark:bg-background">
    <div class="grid w-full max-w-sm gap-6">
      <div class="flex items-center justify-center gap-2 text-lg font-semibold" translate="no">
        <Logo />
        Sprout
      </div>
      <Card>{children}</Card>
    </div>
  </main>
);

/**
 * Asks for the email and the password. `init()` puts it in `/login`; to change its HTML, extend it,
 * override `render()` and register it in the same path, with `styles: "app"` in its meta to use the
 * stylesheet of the app. Frontends in JavaScript can use `/api/auth`.
 */
export class LoginView extends View {
  static override meta: ViewMeta = { requires: "public", styles: "sprout" };

  email = "";
  error = "";

  render(_c: Context): JSX.Element | Promise<JSX.Element> {
    const messages = authMessages(this.lang);
    this.title = messages.login;

    return (
      <Centered>
        <CardTitle as="h1">{messages.loginTitle}</CardTitle>
        <form method="post" class="grid gap-6">
          {this.error && <Alert variant="destructive">{this.error}</Alert>}
          <div class="grid gap-2">
            <Label for="email">{messages.email}</Label>
            <Input id="email" name="email" type="email" autocomplete="username" value={this.email} required />
          </div>
          <div class="grid gap-2">
            <Label for="password">{messages.password}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autocomplete="current-password"
              required
              autofocus={this.error !== ""}
            />
          </div>
          <Button type="submit">{messages.login}</Button>
        </form>
      </Centered>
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
  static override meta: ViewMeta = { requires: "public", styles: "sprout" };

  render(_c: Context): JSX.Element | Promise<JSX.Element> {
    const messages = authMessages(this.lang);
    this.title = messages.logout;
    return (
      <Centered>
        <CardTitle as="h1">{messages.logoutQuestion}</CardTitle>
        <form method="post" class="flex flex-wrap gap-2">
          <Button type="submit">{messages.logout}</Button>
          <Button href="/" variant="outline">
            {messages.stay}
          </Button>
        </form>
      </Centered>
    );
  }

  override async respond(c: Context): Promise<Response> {
    if (!this.auth) throw new Error("LogoutView needs auth in init()");
    if (c.req.method !== "POST") return this.page(c);

    await this.auth.signOut(c);
    return c.redirect("/login", 303);
  }
}
