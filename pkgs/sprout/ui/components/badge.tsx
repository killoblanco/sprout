import { classes, type Props } from "./props";

const variants = {
  default: "border-transparent bg-primary text-primary-foreground",
  secondary: "border-transparent bg-secondary text-secondary-foreground",
  outline: "border-border text-foreground",
  destructive: "border-transparent bg-destructive text-destructive-foreground",
};

export const Badge = ({ variant = "default", class: extra, ...props }: Props<"span"> & { variant?: keyof typeof variants }) => (
  <span
    class={classes(
      "inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
      variants[variant],
      extra,
    )}
    {...props}
  />
);
