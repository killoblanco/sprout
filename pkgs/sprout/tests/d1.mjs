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

// As in D1, all of them or none.
const batch = async (statements) => {
  sqlite.exec("BEGIN");
  try {
    const results = [];
    for (const statement of statements) results.push(await statement.all());
    sqlite.exec("COMMIT");
    return results;
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }
};

export const env = { DB: { prepare, batch }, BETTER_AUTH_SECRET: "only-for-tests-0123456789-abcdefghij" };
