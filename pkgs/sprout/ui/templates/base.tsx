import type { PropsWithChildren } from "hono/jsx";

type BaseTemplateProps = PropsWithChildren<{ title: string; lang: string; styles?: readonly string[]; icon?: string }>;

const BaseTemplate = ({ title, lang, styles = [], icon, children }: BaseTemplateProps) => {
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
      </head>
      <body>{children}</body>
    </html>
  );
};

export default BaseTemplate;
