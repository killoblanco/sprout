/**
 * The files of the app that Sprout loads by itself. A Worker can't look for files, so Vite resolves
 * this when it compiles, and that is why the paths have to be written here.
 */
let files: Record<string, Record<string, unknown>> = {};
try {
  files = (import.meta as any).glob(
    ["/src/models.ts", "/src/models/index.ts", "/src/admin.{ts,tsx}", "/src/admin/index.{ts,tsx}"],
    { eager: true },
  );
} catch {
  // Without Vite, as in `hono routes`, the app has to pass them to init().
}

/** What `src/models.ts` or `src/admin.tsx` exports, or nothing if there is no such file. */
export const discover = (name: "models" | "admin"): Record<string, unknown> => {
  const paths = Object.keys(files).filter((path) => path.startsWith(`/src/${name}.`) || path.startsWith(`/src/${name}/`));
  if (paths.length > 1) throw new Error(`Sprout doesn't know which one to use: ${paths.join(" or ")}. Leave only one`);
  return files[paths[0]!] ?? {};
};
