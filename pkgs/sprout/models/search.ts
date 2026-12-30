import { sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const accents = { a: "áàâäãå", e: "éèêë", i: "íìîï", o: "óòôöõ", u: "úùûü", n: "ñ", c: "ç" };
const letters = Object.entries(accents).flatMap(([plain, marked]) =>
  [...marked, ...marked.toUpperCase()].map((letter) => [letter, plain] as const),
);

/** The same as `folded()`, for what is searched. */
const fold = (text: string) =>
  letters
    .reduce((result, [letter, plain]) => result.replaceAll(letter, plain), text.normalize("NFC"))
    .replace(/[A-Z]/g, (letter) => letter.toLowerCase());

const opening = sql.raw(`lower(${"replace(".repeat(letters.length)}`);
const closing = sql.raw(`${letters.map(([letter, plain]) => `,'${letter}','${plain}')`).join("")})`);

/** Without accents or capitals. SQLite only knows the capitals of English, and D1 can't add functions. */
export const folded = (text: SQL | AnySQLiteColumn): SQL => sql`${opening}${text}${closing}`;

/** Each word has to be in some of the columns. */
// ponytail: reads the whole table; needs FTS5 once a table has hundreds of thousands of records
export const matches = (columns: AnySQLiteColumn[], text: string): SQL[] => {
  // The words are limited because D1 limits the size of a query.
  const words = [...new Set(fold(text).split(/\s+/).filter(Boolean))].slice(0, 8);
  const all = sql.join(columns.map((column) => sql`coalesce(${column}, '')`), sql` || char(10) || `);
  // Not LIKE: D1 rejects the patterns of more than 50 bytes, and % and _ are special.
  return words.map((word) => sql`instr(${folded(all)}, ${word}) > 0`);
};
