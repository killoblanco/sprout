import type { Context, Handler } from "hono";
import { html } from "hono/html";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import BaseTemplate from "../ui/templates/base";
import { metaOf, type ViewMeta } from "./meta";

export class View {
  /** What is fixed. A view also has the meta of the views it extends. */
  static meta: ViewMeta = {};

  /** Assign it in `render()` if it depends on the data. */
  title: string;
  lang: string;

  constructor() {
    const { title = "Sprout", lang = "en" } = metaOf(this.constructor as typeof View);
    this.title = title;
    this.lang = lang;
  }

  render(c: Context): JSX.Element | Promise<JSX.Element> {
    throw new Error(`${this.constructor.name} must implement render()`);
  }

  /** Answers the request. By default, with the page of `render()`. */
  respond(c: Context): Response | Promise<Response> {
    return this.page(c);
  }

  static get handler(): Handler {
    metaOf(this); // Fails when the app starts, not in the first request.
    return (c) => new this().respond(c);
  }

  protected async page(c: Context, status: ContentfulStatusCode = 200): Promise<Response> {
    const content = await this.render(c);

    return c.html(
      html`<!DOCTYPE html>${(
        <BaseTemplate title={this.title} lang={this.lang}>
          {content}
        </BaseTemplate>
      )}`,
      status,
    );
  }
}

export default View;
