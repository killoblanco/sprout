import { classes, focusRing, type Props } from "./props";

const base =
  "inline-flex shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap no-underline disabled:pointer-events-none disabled:opacity-50";

const variants = {
  default: "bg-primary text-primary-foreground hover:bg-primary/85 active:bg-primary/75",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/70 active:bg-secondary/60",
  outline: "border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
  ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/85 active:bg-destructive/75",
  link: "text-foreground underline underline-offset-4 hover:decoration-2",
};

const sizes = {
  default: "h-9 px-4 text-sm",
  sm: "h-8 px-3 text-sm",
  lg: "h-11 px-6 text-base",
  /** For a single icon. It needs an `aria-label`. */
  icon: "size-9",
};

export interface ButtonStyle {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

type ButtonProps = ButtonStyle & ((Props<"button"> & { href?: undefined }) | (Props<"a"> & { href: string }));

/** With `href` it is a link with the look of a button. */
export const Button = ({ variant = "default", size = "default", class: extra, ...props }: ButtonProps) => {
  const look = classes(base, focusRing, variants[variant], sizes[size], extra);
  return props.href === undefined ? <button class={look} {...props} /> : <a class={look} {...props} />;
};
