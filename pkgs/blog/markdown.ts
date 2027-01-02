import MarkdownIt from "markdown-it";

// HTML stays off, so it is shown as text: whoever writes posts can't put scripts in the site.
const markdown = new MarkdownIt({ html: false, linkify: true });

/** The HTML of a post. Its headings go one level down, because the title of the page is the `<h1>`. */
export const render = (body: string): string => {
  const tokens = markdown.parse(body, {});
  for (const token of tokens) {
    if (token.type === "heading_open" || token.type === "heading_close") token.tag = `h${Math.min(6, Number(token.tag[1]) + 1)}`;
    for (const child of token.children ?? []) if (child.type === "image") child.attrSet("loading", "lazy");
  }
  // The keyboard can scroll them only if they get the focus. In the text, "<" is already escaped.
  return markdown.renderer.render(tokens, markdown.options, {}).replaceAll("<pre>", '<pre tabindex="0">');
};

/** The beginning of a post, without Markdown. */
export const excerpt = (body: string, length = 160): string => {
  // Enough to fill it, without reading a long post for each line of a list.
  const tokens = markdown.parse(body.slice(0, 2000), {}).filter(({ type }) => type === "inline");
  const words = tokens
    .map(({ children }) => (children ?? []).map(({ type, content }) => (type === "text" || type === "code_inline" ? content : type.endsWith("break") ? " " : "")).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return words.length <= length ? words : `${words.slice(0, length).replace(/\s+\S*$/, "")}…`;
};
