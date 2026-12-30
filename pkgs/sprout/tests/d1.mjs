// Stands in for "cloudflare:workers": the part of D1 that Drizzle uses, over SQLite in memory.
import { DatabaseSync } from "node:sqlite";

export const sqlite = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });

const prepare = (sql) => {
  const statement = (params) => ({
    bind: (...values) => statement(values),
    all: async () => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: {} }),
    run: async () => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: {} }),
    raw: async () => {
      const query = sqlite.prepare(sql);
      query.setReturnArrays(true);
      return query.all(...params);
    },
  });
  return statement([]);
};

export const env = { DB: { prepare }, BETTER_AUTH_SECRET: "only-for-tests-0123456789-abcdefghij" };
