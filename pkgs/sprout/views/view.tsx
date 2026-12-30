import type { Context, Handler } from "hono";
import { html } from "hono/html";
import type { JSX } from "hono/jsx/jsx-runtime";
import BaseTemplate from "../ui/templates/base";

export class View {
  title = "Sprout";
  lang = "en";

  render(c: Context): JSX.Element | Promise<JSX.Element> {
    throw new Error(`${this.constructor.name} must implement render()`);
  }

  static get handler(): Handler {
    return async (c) => {
      const view = new this();
      const content = await view.render(c);

      return c.html(
        html`<!DOCTYPE html>${(
          <BaseTemplate title={view.title} lang={view.lang}>
            {content}
          </BaseTemplate>
        )}`,
      );
    };
  }
}

export default View;
