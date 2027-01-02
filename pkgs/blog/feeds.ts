const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

/** Text inside XML, which doesn't accept control characters, not even escaped. */
const xml = (value: string) => value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "").replace(/[&<>"']/g, (letter) => escapes[letter]!);

interface Channel {
  title: string;
  description: string;
  lang: string;
  url: string;
  items: { title: string; url: string; description: string; date: Date; category?: string }[];
}

export const rss = ({ title, description, lang, url, items }: Channel): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${xml(title)}</title>
<link>${xml(url)}</link>
<description>${xml(description)}</description>
<language>${xml(lang)}</language>
<atom:link href="${xml(url)}/feed.xml" rel="self" type="application/rss+xml"/>
${items
  .map(
    (item) => `<item>
<title>${xml(item.title)}</title>
<link>${xml(item.url)}</link>
<guid>${xml(item.url)}</guid>
<pubDate>${item.date.toUTCString()}</pubDate>${item.category ? `\n<category>${xml(item.category)}</category>` : ""}
<description>${xml(item.description)}</description>
</item>`,
  )
  .join("\n")}
</channel>
</rss>
`;

export const sitemap = (pages: { url: string; date?: Date }[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(({ url, date }) => `<url><loc>${xml(url)}</loc>${date ? `<lastmod>${date.toISOString()}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
