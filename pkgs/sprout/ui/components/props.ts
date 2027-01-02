import type { JSX } from "hono/jsx/jsx-runtime";

/**
 * The attributes of an element. `class` is to place a component (`mt-4`, `w-full`). To change its look there are
 * `variant` and `size`: when two Tailwind classes set the same thing, the order of the CSS decides, not yours.
 */
export type Props<T extends keyof JSX.IntrinsicElements> = JSX.IntrinsicElements[T] & {
  class?: string;
  /** It is `class`, as in HTML. */
  className?: never;
};

export const classes = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
