import { Hono, type Env } from "hono";
import { View } from "./views";

class Sprout {
  init<E extends Env>({ urls }: { urls?: Hono<E> } = {}): Hono<E> {
    const app = new Hono<E>();

    if (urls) app.route("", urls);

    return app;
  }
}

export default Sprout;
