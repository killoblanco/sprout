import { uiMessages } from "../messages";
import { Button } from "./button";

interface PaginationProps {
  page: number;
  pages: number;
  /** How many records there are in all the pages. */
  count: number;
  url: (page: number) => string;
  lang?: string;
}

export const Pagination = ({ page, pages, count, url, lang = "en" }: PaginationProps) => {
  const messages = uiMessages(lang);
  const number = (value: number) => new Intl.NumberFormat(lang).format(value);
  return (
    <div class="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground tabular-nums">
      <p>{messages.count(count, number(count))}</p>
      {pages > 1 && (
        <nav aria-label={messages.pages} class="flex flex-wrap items-center gap-2">
          <span class="mr-2">{messages.page(number(page), number(pages))}</span>
          {page > 1 && (
            <Button href={url(page - 1)} rel="prev" variant="outline" size="sm">
              {messages.previous}
            </Button>
          )}
          {page < pages && (
            <Button href={url(page + 1)} rel="next" variant="outline" size="sm">
              {messages.next}
            </Button>
          )}
        </nav>
      )}
    </div>
  );
};
