import type { Child } from "hono/jsx";

interface HeadingProps {
  title: string;
  help?: string;
  /** The actions of the page. */
  children?: Child;
}

/** The title of a page. */
export const Heading = ({ title, help, children }: HeadingProps) => (
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="grid min-w-0 gap-1">
      <h1 class="text-2xl font-semibold text-balance break-words">{title}</h1>
      {help && <p class="text-sm break-words text-muted-foreground">{help}</p>}
    </div>
    {children}
  </div>
);
