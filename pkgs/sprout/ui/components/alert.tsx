import { classes, type Props } from "./props";

const variants = {
  default: "border-border text-foreground",
  destructive: "border-destructive text-destructive",
};

/** The destructive one is announced by screen readers. */
export const Alert = ({ variant = "default", class: extra, ...props }: Props<"div"> & { variant?: keyof typeof variants }) => (
  <div
    role={variant === "destructive" ? "alert" : undefined}
    class={classes("grid gap-1 rounded-lg border bg-card px-4 py-3 text-sm break-words", variants[variant], extra)}
    {...props}
  />
);
