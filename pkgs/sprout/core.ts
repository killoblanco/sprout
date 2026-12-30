import { Hono, type Env } from "hono";
import { csrf } from "hono/csrf";

interface SproutOptions<E extends Env> {
  urls?: Hono<E>;
  /** Time zone of the dates in the forms, such as "America/Bogota". */
  timeZone?: string;
}

class Sprout {
  init<E extends Env>({ urls, timeZone = "UTC" }: SproutOptions<E> = {}): Hono<E> {
    // Throws now if the time zone doesn't exist, instead of in the first form with a date.
    new Intl.DateTimeFormat("en", { timeZone });

    const app = new Hono<E>();

    app.use(csrf());
    app.use(async (c, next) => {
      c.set("timeZone" as never, timeZone as never);
      await next();
    });
    if (urls) app.route("", urls);

    return app;
  }
}

export default Sprout;
