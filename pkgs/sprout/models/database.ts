import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";

/**
 * The D1 database bound as `DB`. The import is dynamic because "cloudflare:workers" only exists
 * inside Workers, and `sprout makemigrations` loads the models in Node.
 */
export const database = async (): Promise<DrizzleD1Database> => {
  // @ts-ignore: its types come from the app, which generates them from its bindings
  const { env } = await import("cloudflare:workers");
  const binding = (env as unknown as { DB?: never }).DB;
  if (!binding) throw new Error("Models need a D1 binding named DB. Declare it in cloudflare.config.ts");

  return drizzle(binding);
};
