import type { Child } from "hono/jsx";
import { uiMessages } from "../messages";
import { Button } from "./button";
import { classes, focusRing } from "./props";

interface LayoutProps {
  /** Name of the app, or its logo. */
  brand: Child;
  items: readonly { href: string; label: string; icon?: Child }[];
  /** The path of the request, `c.req.path`, to mark where it is. */
  path?: string;
  lang?: string;
  /** Goes at the end of the menu. */
  footer?: Child;
  children?: Child;
}

/** A page with a side menu. On phones, a button opens it. */
export const Layout = ({ brand, items, path = "", lang = "en", footer, children }: LayoutProps) => {
  const messages = uiMessages(lang);
  // In /admin/users/1 it is "/admin/users", and not "/admin" too.
  const [current] = items
    .filter(({ href }) => path === href || path.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length);

  return (
    <div class="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#content"
        class={classes("sr-only rounded-md bg-background px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10", focusRing)}
      >
        {messages.skip}
      </a>
      <header class="flex items-center justify-between gap-4 border-b border-border px-4 py-2 md:hidden">
        <div class="min-w-0 truncate font-semibold">{brand}</div>
        <Button type="button" variant="outline" size="sm" popovertarget="layout-menu">
          {messages.menu}
        </Button>
      </header>
      <aside
        id="layout-menu"
        popover="auto"
        class={classes(
          "m-0 h-dvh max-h-none w-60 max-w-[85vw] flex-col gap-6 overscroll-contain border-r border-sidebar-border bg-sidebar p-4 text-sidebar-foreground",
          "backdrop:bg-black/60 open:flex md:sticky md:top-0 md:flex md:w-auto",
        )}
      >
        <div class="truncate px-2 font-semibold">{brand}</div>
        <nav aria-label={messages.menu} class="grid gap-1">
          {items.map((item) => (
            <a
              href={item.href}
              aria-current={item !== current ? undefined : item.href === path ? "page" : "true"}
              class={classes(
                "flex min-w-0 touch-manipulation items-center gap-2 rounded-md px-2 py-1.5 text-sm no-underline hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                "aria-[current]:bg-sidebar-accent aria-[current]:font-medium aria-[current]:text-sidebar-accent-foreground",
                focusRing,
              )}
            >
              {item.icon}
              <span class="truncate">{item.label}</span>
            </a>
          ))}
        </nav>
        {footer && <div class="mt-auto grid min-w-0 gap-2 border-t border-sidebar-border pt-4 text-sm">{footer}</div>}
      </aside>
      <main id="content" class="grid min-w-0 grid-cols-1 content-start gap-6 p-4 md:p-8">
        {children}
      </main>
    </div>
  );
};
