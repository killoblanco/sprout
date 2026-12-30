import type { Context, Handler } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import BaseLayout from "../ui/templates/base";

export class View {
  render(c: Context): JSX.Element | Promise<JSX.Element> {
    throw new Error(`${this.constructor.name} must implement render()`);
  }

  static get handler(): Handler {
    return async (c) =>
      c.html(<BaseLayout>{await new this().render(c)}</BaseLayout>);
  }
}

export default View;
