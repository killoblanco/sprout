import { createContext, useContext, useId, type PropsWithChildren } from "hono/jsx";
import { Button, type ButtonStyle } from "./button";
import { classes, focusRing, type Props } from "./props";

const MenuId = createContext("");

/** A list of links and buttons that opens without JavaScript. They are reached with Tab, not with the arrows. */
export const DropdownMenu = ({ children }: PropsWithChildren) => <MenuId.Provider value={useId()}>{children}</MenuId.Provider>;

export const DropdownMenuTrigger = ({ variant = "outline", ...props }: Props<"button"> & ButtonStyle) => (
  <Button type="button" popovertarget={useContext(MenuId)} variant={variant} {...props} />
);

export const DropdownMenuContent = ({ class: extra, ...props }: Props<"div">) => (
  <div
    id={useContext(MenuId)}
    popover="auto"
    class={classes(
      // Browsers that can't place it next to the button show it in the middle.
      "supports-[position-area:bottom]:inset-auto supports-[position-area:bottom]:m-0 supports-[position-area:bottom]:my-1",
      "[position-area:bottom_span-right] [position-try-fallbacks:flip-inline,flip-block,flip-block_flip-inline]",
      "min-w-40 overscroll-contain rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md",
      extra,
    )}
    {...props}
  />
);

const item =
  "flex w-full cursor-pointer touch-manipulation items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm no-underline hover:bg-accent hover:text-accent-foreground";

type ItemProps = (Props<"button"> & { href?: undefined }) | (Props<"a"> & { href: string });

/** With `href`, a link. Without it, a button, usually to submit a form. */
export const DropdownMenuItem = ({ class: extra, ...props }: ItemProps) => {
  const look = classes(item, focusRing, extra);
  return props.href === undefined ? <button class={look} {...props} /> : <a class={look} {...props} />;
};
