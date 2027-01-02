import type { Context, Handler } from "hono";
import { html } from "hono/html";
import type { Child } from "hono/jsx";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { stylesheet } from "../ui";
import { favicon } from "../ui/components/logo";
import BaseTemplate from "../ui/templates/base";
import type Auth from "../auth/auth";
import type { Access } from "../auth/auth";
import { authMessages } from "../auth/messages";
import type { AuthUser } from "../auth/models";
import type { Row } from "../models";
import { settingsOf } from "../settings";
import { metaOf, type ViewMeta } from "./meta";

/** Whether the answer should be JSON. The same URL answers both, and the browser must not mix them up. */
export const wantsJson = (c: Context): boolean => {
  c.header("Vary", "Accept");
  return c.req.header("Accept")?.includes("application/json") ?? false;
};

export class View {
  /** What is fixed. A view also has the meta of the views it extends. */
  static meta: ViewMeta = {};

  /** Assign it in `render()` if it depends on the data. */
  title: string;
  lang: string;
  /** The one of `init()`, to write dates. */
  timeZone = "UTC";

  /** What the pages with the styles of Sprout say after their title. */
  protected site = "Sprout";
  protected auth: Auth | null = null;
  private access: Access | null = null;

  constructor() {
    const { title = "Sprout", lang = "en" } = metaOf(this.constructor as typeof View);
    this.title = title;
    this.lang = lang;
  }

  render(c: Context): JSX.Element | Promise<JSX.Element> {
    throw new Error(`${this.constructor.name} must implement render()`);
  }

  /** What to add to the `<head>`, such as `<meta name="description" content="..." />`. It runs after `render()`. */
  head?(c: Context): Child;

  /** Answers the request. By default, with the page of `render()`. */
  respond(c: Context): Response | Promise<Response> {
    return this.page(c);
  }

  /** Who is logged in. */
  get user(): Row<AuthUser> | null {
    return this.access?.user ?? null;
  }

  /** Whether the roles of the user allow something: `this.can("invoice.update")`. */
  can(permission: string): boolean {
    if (!this.auth) throw new Error(`Can't check "${permission}": init() has no auth`);
    return this.auth.can(this.access, permission);
  }

  /** To register it in a URL: `urls.get("/facturas", FacturasPage.handler)`. */
  static get handler(): Handler {
    return this.guarded();
  }

  /** The handler, asking for all of these instead of what the view requires by itself. */
  static guarded(...requires: string[]): Handler {
    const { lang } = metaOf(this); // Fails when the app starts, not in the first request.

    return async (c) => {
      const settings = settingsOf(c);
      const view = new this();
      view.lang = lang ?? settings.lang;
      view.timeZone = settings.timeZone;
      view.auth = settings.auth;
      view.access = (await settings.auth?.access(c)) ?? null;
      const needed = requires.length > 0 ? requires : [view.requires];
      for (const each of needed) {
        const refused = view.refuse(c, each);
        if (refused) return refused;
      }
      return view.respond(c);
    };
  }

  protected get requires(): string {
    return metaOf(this.constructor as typeof View).requires ?? "public";
  }

  /** The answer for those who can't use the view, before it does anything. */
  private refuse(c: Context, requires: string): Response | undefined {
    const { access } = this;
    // Otherwise it could be seen by going back after logging out.
    if (access || requires !== "public") c.header("Cache-Control", "private, no-store");
    if (requires === "public") return;
    if (!this.auth) throw new Error(`${this.constructor.name} requires "${requires}", but init() has no auth`);

    // First, so a permission that doesn't exist fails for everyone.
    const allowed =
      requires === "login" ? access !== null
      : requires === "superuser" ? access?.user.superuser
      : this.auth.can(access, requires);
    if (allowed) return;

    const json = wantsJson(c);
    if (access) {
      const { forbidden } = authMessages(this.lang);
      return json ? c.json({ error: forbidden }, 403) : c.text(forbidden, 403);
    }
    if (json) return c.json({ error: authMessages(this.lang).login }, 401);
    const { pathname, search } = new URL(c.req.url);
    return c.redirect(`/login?next=${encodeURIComponent(pathname + search)}`, 303);
  }

  protected async page(c: Context, status: ContentfulStatusCode = 200): Promise<Response> {
    const content = await this.render(c);
    const { ui } = settingsOf(c);
    const own = metaOf(this.constructor as typeof View).styles === "sprout";
    const styles = (own ? [stylesheet, ui.theme] : [ui.css]).filter((url) => url !== undefined);

    return c.html(
      html`<!DOCTYPE html>${(
        <BaseTemplate
          title={own ? `${this.title} · ${this.site}` : this.title}
          lang={this.lang}
          styles={styles}
          icon={own ? favicon : undefined}
          head={this.head?.(c)}
        >
          {content}
        </BaseTemplate>
      )}`,
      status,
    );
  }
}

export default View;
