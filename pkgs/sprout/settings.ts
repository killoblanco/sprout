import type { Context } from "hono";
import type Auth from "./auth/auth";
import type { AnyModel } from "./models/table";

export interface UiOptions {
  /** URL of the stylesheet of the views of the app. */
  css?: string;
  /** URL of a stylesheet for `/admin`, `/login` and `/logout`, after the one of Sprout, to change variables such as `--primary`. */
  theme?: string;
}

/** What `init()` configures, for the views. */
export interface Settings {
  timeZone: string;
  lang: string;
  auth: Auth | null;
  /** The ones of the app, with the ones they reference. */
  models: readonly AnyModel[];
  ui: UiOptions;
}

const key = "sprout" as never;

export const setSettings = (c: Context<any>, settings: Settings) => c.set(key, settings as never);

export const settingsOf = (c: Context): Settings => c.get(key) ?? { timeZone: "UTC", lang: "en", auth: null, models: [], ui: {} };
