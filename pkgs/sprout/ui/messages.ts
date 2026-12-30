const catalog = {
  en: { menu: "Menu", skip: "Skip to content" },
  es: { menu: "Menú", skip: "Saltar al contenido" },
};

export const uiMessages = (lang: string) => catalog[lang.split("-")[0] as keyof typeof catalog] ?? catalog.en;
