import type { Hono } from "hono";
import type { AnyModel } from "./models/table";
import type { Text } from "./models/text";

/** What a plugin adds to an app. The app can replace all of it. */
export interface PluginParts {
  /** Such as "Blog": groups its models under this name in the menu of the admin. */
  title?: Text;
  /** With their whole path, such as "/blog". They go after the ones of the app, so the app wins. */
  urls?: Hono<any>;
  /** `ModelAdmin` classes. If the app exports one for the same model, that one is used. */
  admin?: Record<string, unknown>;
}

/**
 * Something ready to use in an app: `init({ plugins: [blog()] })`. It runs once, when the app starts, and receives
 * the models of the app. Its own models go in `src/models.ts`, because the migrations are made from there.
 */
export type Plugin = (app: { models: readonly AnyModel[] }) => PluginParts;
