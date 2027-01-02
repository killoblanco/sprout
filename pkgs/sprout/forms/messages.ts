import type { z } from "zod";

const catalog = {
  en: {
    required: "This field is required",
    invalid: "This value is not valid",
    unique: "Another record already has this value",
    tooShort: (n: string) => `Write at least ${n} characters`,
    tooLong: (n: string) => `Write at most ${n} characters`,
    tooSmall: (n: string) => `It must be ${n} or more`,
    tooBig: (n: string) => `It must be ${n} or less`,
    submit: "Save",
    yes: "Yes",
    no: "No",
  },
  es: {
    required: "Este campo es obligatorio",
    invalid: "Este valor no es válido",
    unique: "Ya hay otro registro con este valor",
    tooShort: (n: string) => `Escribe al menos ${n} caracteres`,
    tooLong: (n: string) => `Escribe como máximo ${n} caracteres`,
    tooSmall: (n: string) => `Debe ser ${n} o más`,
    tooBig: (n: string) => `Debe ser ${n} o menos`,
    submit: "Guardar",
    yes: "Sí",
    no: "No",
  },
};

/** Messages for a language such as "es" or "es-CO". English if there is no translation. */
export const messagesFor = (lang: string) => catalog[lang.split("-")[0] as keyof typeof catalog] ?? catalog.en;

/** Explains a Zod issue. The messages written in the schema of a field win over these. */
export const explain = (issue: z.core.$ZodRawIssue, lang: string, format: (limit: number) => string): string => {
  const messages = messagesFor(lang);
  const isNumber = (issue.code === "too_small" || issue.code === "too_big") && /^(number|int)$/.test(issue.origin);
  if (issue.code === "too_small" && issue.inclusive !== false) {
    if (issue.origin === "string") return messages.tooShort(String(issue.minimum));
    if (isNumber) return messages.tooSmall(format(Number(issue.minimum)));
  }
  if (issue.code === "too_big" && issue.inclusive !== false) {
    if (issue.origin === "string") return messages.tooLong(String(issue.maximum));
    if (isNumber) return messages.tooBig(format(Number(issue.maximum)));
  }
  return messages.invalid;
};
