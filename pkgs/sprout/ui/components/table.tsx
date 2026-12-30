import type { Child } from "hono/jsx";
import { classes, type Props } from "./props";

/** Give it the usual `<thead>` and `<tbody>`. If it doesn't fit, it scrolls by itself. */
export const Table = ({ class: extra, ...props }: Props<"table">) => (
  <div class={classes("min-w-0 overflow-x-auto rounded-lg border border-border", extra)}>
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
}

interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly Column<T>[];
  /** What to show when there are no rows. */
  empty?: Child;
  class?: string;
}

export const DataTable = <T,>({ rows, columns, empty, class: extra }: DataTableProps<T>) => {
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
          {columns.map(({ header, numeric }) => (
            <th scope="col">{numeric ? <div class="text-right">{header}</div> : header}</th>
          ))}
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
