#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const usage = `Usage: sprout makemigrations [name] [--models src/models.ts] [--dir migrations]

Compares the models with the last snapshot and writes the SQL of the changes.
Apply it with: cf d1 migrations apply <database-id>`;

const findModels = (path) => {
  const candidates = path ? [path] : ["src/models.ts", "src/models/index.ts"];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`No models found in ${candidates.join(" or ")}. Use --models to say where they are`);
  return resolve(found);
};

/** Runs `task` with a loader for TypeScript modules, using the Vite of the app. */
const withLoader = async (task) => {
  let vitePath;
  try {
    vitePath = createRequire(join(process.cwd(), "package.json")).resolve("vite");
  } catch {
    throw new Error("Vite is not installed. Run this command from the folder of your app");
  }
  const { createServer } = await import(pathToFileURL(vitePath).href);
  const server = await createServer({
    configFile: false,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
    ssr: { noExternal: ["@kevolution/sprout"] },
  });
  try {
    return await task((path) => server.ssrLoadModule(path));
  } finally {
    await server.close();
  }
};

/** Asks whether something is new or renamed, and returns the answer as a Drizzle hint. */
const askRename = async (ask, missing, candidates) => {
  const name = missing.entity.at(-1);
  const where = missing.kind === "column" ? ` in "${missing.entity[1]}"` : "";
  const options = ["It is new", ...candidates.map((candidate) => `It was called "${candidate}"`)];

  console.log(`\nThe ${missing.kind} "${name}"${where} is not in the last migration:`);
  options.forEach((option, index) => console.log(`  ${index}) ${option}`));

  for (;;) {
    const answer = (await ask("Choose a number: ")).trim();
    if (!/^\d+$/.test(answer) || !options[answer]) continue;
    if (answer === "0") return { type: "create", kind: missing.kind, entity: missing.entity };
    const from = [...missing.entity.slice(0, -1), candidates[answer - 1]];
    return { type: "rename", kind: missing.kind, from, to: missing.entity };
  }
};

const makeMigrations = (name, { models: modelsPath, dir }) =>
  withLoader(async (load) => {
    if (name && !/^\w+$/.test(name)) throw new Error("The name can only have letters, numbers and _");

    const { migrate, modelsIn, renameCandidates, snapshotOf } = await load(
      fileURLToPath(new URL("./migrations/generate.ts", import.meta.url)),
    );
    const path = findModels(modelsPath);
    const models = modelsIn(await load(path));
    if (models.length === 0) throw new Error(`${path} doesn't export any model`);

    const snapshotPath = join(dir, "snapshot.json");
    const isFirst = !existsSync(snapshotPath);
    const numbers = (existsSync(dir) ? readdirSync(dir) : []).map((file) => Number(file.match(/^(\d+)_.*\.sql$/)?.[1] ?? 0));
    if (isFirst && numbers.some(Boolean)) throw new Error(`${dir} has migrations but no snapshot.json. Restore it`);

    const previous = isFirst ? await snapshotOf([]) : JSON.parse(readFileSync(snapshotPath, "utf8"));
    const current = await snapshotOf(models, previous);

    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const lines = prompt[Symbol.asyncIterator]();
    const ask = async (question) => {
      process.stdout.write(question);
      const { value, done } = await lines.next();
      if (done) throw new Error("This change needs an answer. Run the command in an interactive terminal");
      return value;
    };

    const hints = [];
    let migration;
    try {
      while (!migration) {
        try {
          migration = await migrate(previous, current, hints);
        } catch (error) {
          if (error.code !== "missing_hints") throw error;
          const unsupported = error.missingHints.find((hint) => hint.type !== "rename_or_create");
          if (unsupported) throw new Error(`Can't resolve this change: ${JSON.stringify(unsupported)}`);
          for (const missing of error.missingHints) {
            hints.push(await askRename(ask, missing, renameCandidates(previous, current, hints, missing)));
          }
        }
      }
    } finally {
      prompt.close();
    }

    const { statements, lost } = migration;
    if (statements.length === 0) return console.log("No changes in the models");

    const number = String(Math.max(0, ...numbers) + 1).padStart(4, "0");
    const file = join(dir, `${number}_${name ?? (isFirst ? "initial" : "auto")}.sql`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, `${statements.join("\n")}\n`, { flag: "wx" });
    writeFileSync(snapshotPath, `${JSON.stringify(current, null, 2)}\n`);
    console.log(`Created ${file}`);

    if (lost.length > 0) console.warn(`Warning: applying it deletes the data of ${lost.join(", ")}`);
  });

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { models: { type: "string" }, dir: { type: "string", default: "migrations" }, help: { type: "boolean", short: "h" } },
  });
  const [command, name, ...rest] = positionals;

  if (values.help) console.log(usage);
  else if (command !== "makemigrations" || rest.length > 0) throw new Error(usage);
  else await makeMigrations(name, values);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
