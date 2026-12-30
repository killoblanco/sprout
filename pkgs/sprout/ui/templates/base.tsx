import type { PropsWithChildren } from "hono/jsx";

const BaseTemplate = ({ children }: PropsWithChildren) => {
  return (
    <html>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Document</title>
      </head>
      <body>
        <p>template</p>
        {children}
      </body>
    </html>
  );
};

export default BaseTemplate;
