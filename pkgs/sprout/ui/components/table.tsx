import type { Child } from "hono/jsx";
import { classes, focusRing, type Props } from "./props";

/**
 * Give it the usual `<thead>` and `<tbody>`. If it doesn't fit, it scrolls by itself. It is `relative` to keep inside
 * the texts with `sr-only`, which would widen the page.
 */
export const Table = ({ class: extra, ...props }: Props<"table">) => (
  <div class={classes("relative min-w-0 overflow-x-auto rounded-lg border border-border", extra)}>
    <table
      class={classes(
        "w-full text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:h-10 [&_th]:px-4 [&_th]:text-left [&_th]:font-medium",
        "[&_th]:whitespace-nowrap [&_th]:text-muted-foreground [&_tbody_tr]:border-t [&_tbody_tr:hover]:bg-muted/50",
      )}
      {...props}
    />
  </div>
);

export interface Column<T> {
  header: string;
  cell: (row: T) => Child;
  /** Aligned to the right, with digits of the same width. */
  numeric?: boolean;
  /** The field that sorts by this column. */
  sort?: string;
}

interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly Column<T>[];
  /** What to show when there are no rows. */
  empty?: Child;
  /** The current order: "total", or "-total" from high to low. */
  sort?: string;
  /** Where the header of a column with `sort` goes. Without it, the headers are only text. */
  sortUrl?: (sort: string) => string;
  class?: string;
}

const SortLink = <T,>({ column, sort, sortUrl }: { column: Column<T>; sort?: string; sortUrl: (sort: string) => string }) => {
  const ascending = sort === column.sort;
  return (
    <a
      href={sortUrl(ascending ? `-${column.sort}` : column.sort!)}
      class={classes(
        "inline-flex touch-manipulation items-center gap-1 rounded-sm no-underline hover:text-foreground",
        // The arrow goes on the side where it doesn't move the text away from its numbers.
        column.numeric ? "flex-row-reverse" : undefined,
        focusRing,
      )}
    >
      {column.header}
      {/* Always there, so the columns don't move when the order changes. */}
      <span aria-hidden="true" class="w-3">
        {ascending ? "↑" : sort === `-${column.sort}` ? "↓" : ""}
      </span>
    </a>
  );
};

export const DataTable = <T,>({ rows, columns, empty, sort, sortUrl, class: extra }: DataTableProps<T>) => {
  if (rows.length === 0 && empty !== undefined) {
    return (
      <div class={classes("rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground", extra)}>
        {empty}
      </div>
    );
  }
  return (
    <Table class={extra}>
      <thead>
        <tr>
          {columns.map((column) => {
            const header = column.sort && sortUrl ? <SortLink column={column} sort={sort} sortUrl={sortUrl} /> : column.header;
            const order = !column.sort ? undefined : sort === column.sort ? "ascending" : sort === `-${column.sort}` ? "descending" : undefined;
            return (
              <th scope="col" aria-sort={order}>
                {column.numeric ? <div class="text-right">{header}</div> : header}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr>
            {columns.map(({ cell, numeric }) => (
              <td class={numeric ? "text-right whitespace-nowrap tabular-nums" : undefined}>{cell(row)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
};
