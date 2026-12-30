import { version } from "./stylesheet";

export * from "./components";
export * from "./templates";

export const stylesheetPath = "/_sprout/ui.css";

/** The styles of the components already compiled, for apps without Tailwind: `init({ ui: { css: stylesheet } })`. */
export const stylesheet = `${stylesheetPath}?v=${version}`;
