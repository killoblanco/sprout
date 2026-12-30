import { classes, type Props } from "./props";

export const Card = ({ class: extra, ...props }: Props<"div">) => (
  <div
    class={classes("grid min-w-0 gap-6 rounded-lg border border-border bg-card p-6 text-card-foreground shadow-sm", extra)}
    {...props}
  />
);

export const CardHeader = ({ class: extra, ...props }: Props<"div">) => (
  <div class={classes("grid gap-1.5", extra)} {...props} />
);

/** `as` is the level of the heading in the page. The one of a page, `h1`, is bigger. */
export const CardTitle = ({ as: Heading = "h2", class: extra, ...props }: Props<"h2"> & { as?: "h1" | "h2" | "h3" }) => (
  <Heading class={classes("font-semibold text-balance break-words", Heading === "h1" ? "text-2xl" : "text-lg", extra)} {...props} />
);

export const CardDescription = ({ class: extra, ...props }: Props<"p">) => (
  <p class={classes("text-sm text-pretty text-muted-foreground", extra)} {...props} />
);

export const CardFooter = ({ class: extra, ...props }: Props<"div">) => (
  <div class={classes("flex flex-wrap items-center gap-2", extra)} {...props} />
);
