import type { Row } from "@kevolution/sprout/models";
import { Alert, Button, Input, Pagination } from "@kevolution/sprout/ui";
import { ListView, View } from "@kevolution/sprout/views";
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { JSX } from "hono/jsx/jsx-runtime";
import { postUrl } from "./admin";
import { rss, sitemap } from "./feeds";
import { excerpt, render } from "./markdown";
import { blogMessages } from "./messages";
import { type BlogPost, Category, type PostModel } from "./models";

export interface BlogOptions {
  /** Where the blog is: "/blog" by default. */
  path?: string;
  /** Its name, "Blog" by default. */
  title?: string;
  /** For search engines and feed readers. */
  description?: string;
  /** Such as "https://example.com", if the app answers in several domains. By default, the one of each request. */
  origin?: string;
  /** Puts the pages in the layout of the app, with its menu and its footer. */
  layout?: (view: View, c: Context, content: Child) => JSX.Element | Promise<JSX.Element>;
}

type Post = Row<BlogPost, "author" | "category">;

const link = "rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const When = ({ date, view }: { date: Date; view: View }) => (
  <time datetime={date.toISOString()}>
    {new Intl.DateTimeFormat(view.lang, { dateStyle: "long", timeZone: view.timeZone }).format(date)}
  </time>
);

const Byline = ({ post, view, path }: { post: Post; view: View; path: string }) => {
  const messages = blogMessages(view.lang);
  return (
    <p class="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {post.publishedAt && <When date={post.publishedAt} view={view} />}
      <span>{messages.by(post.author.name)}</span>
      {post.category && (
        <span>
          {messages.in}{" "}
          <a href={`${path}/category/${encodeURIComponent(post.category.slug)}`} class={link}>
            {post.category.name}
          </a>
        </span>
      )}
    </p>
  );
};

/** The posts with their summary, to use it also in other pages. They need `.with("author", "category")`. */
export const PostList = ({ posts, view, path = "/blog" }: { posts: readonly Post[]; view: View; path?: string }) => (
  <div class="grid gap-10">
    {posts.map((post) => (
      <article class="grid min-w-0 gap-2">
        <h2 class="text-xl font-semibold text-balance break-words">
          <a href={postUrl(path, post.slug)} class="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            {post.title}
          </a>
        </h2>
        <Byline post={post} view={view} path={path} />
        <p class="text-pretty break-words">{post.summary ?? excerpt(post.body)}</p>
      </article>
    ))}
  </div>
);

/** Data for search engines. It is inside a `<script>`, so nothing in it can close that tag. */
const JsonLd = ({ data }: { data: object }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
);

/** The pages of a blog. They depend on the model of the app, so they are created for it. */
export const viewsOf = (Post: PostModel, options: BlogOptions & { path: string }) => {
  const { path, title = "Blog", description, layout } = options;
  const originOf = (c: Context) => options.origin ?? new URL(c.req.url).origin;
  const inLayout = (view: View, c: Context, content: Child) =>
    layout ? layout(view, c, content) : <main class="mx-auto grid max-w-3xl gap-8 p-4 md:p-8">{content}</main>;
  const feedLink = <link rel="alternate" type="application/rss+xml" title={title} href={`${path}/feed.xml`} />;

  class Posts extends ListView {
    static override meta: any = {
      title,
      model: Post,
      requires: "public",
      columns: ["title", "slug", "summary", "publishedAt", "author.name", "category.name"],
      // ponytail: reads every text on each search; a blog with thousands of posts needs FTS5
      search: ["title", "summary", "body"],
      sort: "-publishedAt",
    };

    protected override query(_c: Context) {
      return Post.published();
    }

    override render(c: Context) {
      const { rows, text, count, page, pages } = this.list;
      const messages = blogMessages(this.lang);
      const url = (n: number) => {
        const params = new URLSearchParams({ ...(text && { q: text }), ...(n > 1 && { page: String(n) }) });
        return `${c.req.path}${params.size > 0 ? `?${params}` : ""}`;
      };
      return inLayout(
        this,
        c,
        <>
          <h1 class="text-3xl font-semibold text-balance break-words">{this.title}</h1>
          <form role="search" class="flex flex-wrap gap-2">
            <Input type="search" name="q" value={text} aria-label={messages.search} autocomplete="off" class="max-w-sm min-w-0 flex-1" />
            <Button type="submit" variant="outline">
              {messages.search}
            </Button>
          </form>
          {rows.length > 0 ? (
            <PostList posts={rows} view={this} path={path} />
          ) : (
            <p class="text-muted-foreground">{text ? messages.notFound(text) : messages.empty}</p>
          )}
          {pages > 1 && <Pagination page={page} pages={pages} count={count} url={url} lang={this.lang} />}
        </>,
      );
    }

    override head(c: Context) {
      const { page, text } = this.list;
      return (
        <>
          {description && <meta name="description" content={description} />}
          {text ? <meta name="robots" content="noindex" /> : <link rel="canonical" href={`${originOf(c)}${c.req.path}${page > 1 ? `?page=${page}` : ""}`} />}
          {feedLink}
        </>
      );
    }
  }

  class CategoryPosts extends Posts {
    private category!: Row<Category>;

    protected override query() {
      return Post.published().where({ categoryId: this.category.id });
    }

    override async respond(c: Context) {
      const [category] = await Category.list({ slug: c.req.param("slug")! }, { limit: 1 });
      if (!category) return c.notFound();
      this.category = category;
      this.title = category.name;
      return super.respond(c);
    }
  }

  class PostPage extends View {
    static override meta = { requires: "public" };

    private post!: Post;
    private older?: Row<BlogPost>;
    private newer?: Row<BlogPost>;
    private preview = false;

    override async respond(c: Context) {
      const slug = c.req.param("slug")!;
      const find = async (query: ReturnType<typeof Post.published>) =>
        (await query.with("author", "category").list({ slug }, { limit: 1 }))[0];

      let post = await find(Post.published());
      // The others don't exist, except for who can edit them.
      if (!post && this.auth && this.can(`${Post.meta.table}.update`)) {
        post = await find(Post.where({ slug }));
        this.preview = true;
      }
      if (!post) return c.notFound();
      this.post = post;
      this.title = post.title;

      if (!this.preview) {
        // ponytail: two posts of the same millisecond skip each other
        const next = (filter: object, sort: "publishedAt" | "-publishedAt") => Post.published().list(filter, { sort, limit: 1 });
        const [[older], [newer]] = await Promise.all([
          next({ publishedAt: { lt: post.publishedAt! } }, "-publishedAt"),
          next({ publishedAt: { gt: post.publishedAt! } }, "publishedAt"),
        ]);
        this.older = older;
        this.newer = newer;
      }
      return this.page(c);
    }

    render(c: Context) {
      const { post, older, newer } = this;
      const messages = blogMessages(this.lang);
      return inLayout(
        this,
        c,
        <>
          {this.preview && (
            <Alert>
              <p>
                {messages[post.publishedAt ? "scheduled" : "draft"]}. {messages.onlyYou}
              </p>
            </Alert>
          )}
          <article class="grid min-w-0 gap-6">
            <header class="grid gap-3">
              <h1 class="text-3xl font-semibold text-balance break-words">{post.title}</h1>
              <Byline post={post} view={this} path={path} />
            </header>
            {post.cover && <img src={post.cover} alt={post.coverAlt ?? ""} class="h-auto w-full rounded-lg" />}
            <div class="blog-content" dangerouslySetInnerHTML={{ __html: render(post.body) }} />
          </article>
          {(older || newer) && (
            <nav aria-label={messages.more} class="flex flex-wrap justify-between gap-6 border-t border-border pt-6 text-sm">
              {older && (
                <a href={postUrl(path, older.slug)} rel="prev" class="grid gap-1 rounded-sm underline-offset-4 hover:underline">
                  <span class="text-muted-foreground">{messages.older}</span>
                  <span class="font-medium break-words">{older.title}</span>
                </a>
              )}
              {newer && (
                <a href={postUrl(path, newer.slug)} rel="next" class="ml-auto grid gap-1 rounded-sm text-right underline-offset-4 hover:underline">
                  <span class="text-muted-foreground">{messages.newer}</span>
                  <span class="font-medium break-words">{newer.title}</span>
                </a>
              )}
            </nav>
          )}
        </>,
      );
    }

    override head(c: Context) {
      const { post } = this;
      if (this.preview) return <meta name="robots" content="noindex" />;
      const url = `${originOf(c)}${postUrl(path, post.slug)}`;
      const about = post.summary ?? excerpt(post.body);
      const image = post.cover ? new URL(post.cover, originOf(c)).href : undefined;
      const published = post.publishedAt!.toISOString();
      return (
        <>
          <meta name="description" content={about} />
          <link rel="canonical" href={url} />
          {feedLink}
          <meta property="og:type" content="article" />
          <meta property="og:site_name" content={title} />
          <meta property="og:title" content={post.title} />
          <meta property="og:description" content={about} />
          <meta property="og:url" content={url} />
          <meta property="article:published_time" content={published} />
          {image && <meta property="og:image" content={image} />}
          {image && post.coverAlt && <meta property="og:image:alt" content={post.coverAlt} />}
          <meta name="twitter:card" content={image ? "summary_large_image" : "summary"} />
          <JsonLd
            data={{
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: post.title,
              description: about,
              url,
              image,
              datePublished: published,
              dateModified: post.updatedAt.toISOString(),
              author: { "@type": "Person", name: post.author.name },
            }}
          />
        </>
      );
    }
  }

  class Feed extends View {
    static override meta = { requires: "public" };

    override async respond(c: Context) {
      const posts = await Post.published().with("category").list({}, { sort: "-publishedAt", limit: 20 });
      const url = `${originOf(c)}${path}`;
      const items = posts.map((post) => ({
        title: post.title,
        url: `${originOf(c)}${postUrl(path, post.slug)}`,
        description: post.summary ?? excerpt(post.body),
        date: post.publishedAt!,
        category: post.category?.name,
      }));
      return c.body(rss({ title, description: description ?? title, lang: this.lang, url, items }), 200, {
        "Content-Type": "application/rss+xml; charset=utf-8",
      });
    }
  }

  class Sitemap extends View {
    static override meta = { requires: "public" };

    override async respond(c: Context) {
      const pages: { url: string; date?: Date }[] = [{ url: `${originOf(c)}${path}` }];
      const size = 200;
      // ponytail: reads whole posts, in parts to not fill the memory; thousands of them need a query with only two columns
      for (let offset = 0; ; offset += size) {
        const posts = await Post.published().list({}, { sort: "id", limit: size, offset });
        pages.push(...posts.map(({ slug, updatedAt }) => ({ url: `${originOf(c)}${postUrl(path, slug)}`, date: updatedAt })));
        if (posts.length < size) break;
      }
      return c.body(sitemap(pages), 200, { "Content-Type": "application/xml; charset=utf-8" });
    }
  }

  return { Posts, CategoryPosts, PostPage, Feed, Sitemap };
};
