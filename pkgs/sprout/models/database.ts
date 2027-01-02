import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";

/**
 * The bindings of the Worker. The import is dynamic because "cloudflare:workers" only exists
 * inside Workers, and `sprout makemigrations` loads the models in Node.
 */
export const bindings = async (): Promise<Record<string, unknown>> => {
  // @ts-ignore: its types come from the app, which generates them from its bindings
  const { env } = await import("cloudflare:workers");
  return env as unknown as Record<string, unknown>;
};

/** The D1 database bound as `DB`. */
export const database = async (): Promise<DrizzleD1Database> => {
  const { DB } = await bindings();
  if (!DB) throw new Error("Models need a D1 binding named DB. Declare it in cloudflare.config.ts");

  return drizzle(DB as never);
};
