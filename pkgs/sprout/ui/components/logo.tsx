import { classes } from "./props";

// ponytail: an emoji until Sprout has its own logo; each system draws it its way
const sprout = "🌱";

/** It is decorative: write the name next to it. */
export const Logo = ({ class: extra }: { class?: string }) => (
  <span aria-hidden="true" class={classes("shrink-0 text-2xl leading-none", extra)}>
    {sprout}
  </span>
);

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${sprout}</text></svg>`;

/** The same, for the tab of the browser. */
export const favicon = `data:image/svg+xml,${encodeURIComponent(icon)}`;
