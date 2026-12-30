import type { PropsWithChildren } from "hono/jsx";

type BaseTemplateProps = PropsWithChildren<{ title: string; lang: string }>;

const BaseTemplate = ({ title, lang, children }: BaseTemplateProps) => {
  return (
    <html lang={lang}>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{title}</title>
      </head>
      <body>{children}</body>
    </html>
  );
};

export default BaseTemplate;
