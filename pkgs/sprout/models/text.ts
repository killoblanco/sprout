/** Something that people read, which can depend on the language. */
export type Text = string | ((lang: string) => string);

export const textIn = (text: Text, lang: string): string => (typeof text === "function" ? text(lang) : text);
