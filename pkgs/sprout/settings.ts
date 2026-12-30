import type { Context } from "hono";
import type Auth from "./auth/auth";

/** What `init()` configures, for the views. */
export interface Settings {
  timeZone: string;
  lang: string;
  auth: Auth | null;
}

const key = "sprout" as never;

export const setSettings = (c: Context<any>, settings: Settings) => c.set(key, settings as never);

export const settingsOf = (c: Context): Settings => c.get(key) ?? { timeZone: "UTC", lang: "en", auth: null };
