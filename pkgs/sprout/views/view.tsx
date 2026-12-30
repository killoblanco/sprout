import type { Context, Handler } from "hono";
import { html } from "hono/html";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import BaseTemplate from "../ui/templates/base";

export class View {
  title = "Sprout";
  lang = "en";

  render(c: Context): JSX.Element | Promise<JSX.Element> {
    throw new Error(`${this.constructor.name} must implement render()`);
  }

  /** Answers the request. By default, with the page of `render()`. */
  respond(c: Context): Response | Promise<Response> {
    return this.page(c);
  }

  static get handler(): Handler {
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
