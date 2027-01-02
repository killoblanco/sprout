import type { Child, PropsWithChildren } from "hono/jsx";

type BaseTemplateProps = PropsWithChildren<{ title: string; lang: string; styles?: readonly string[]; icon?: string; head?: Child }>;

const BaseTemplate = ({ title, lang, styles = [], icon, head, children }: BaseTemplateProps) => {
  return (
    <html lang={lang}>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{title}</title>
        {icon && <link rel="icon" href={icon} />}
        {styles.map((href) => (
          <link rel="stylesheet" href={href} />
        ))}
        {head}
      </head>
      <body>{children}</body>
    </html>
  );
};

export default BaseTemplate;
