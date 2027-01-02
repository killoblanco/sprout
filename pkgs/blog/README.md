# @kevolution/sprout-blog

A blog for [Sprout](../../README.md): a list with search and pages, posts, categories, RSS, a sitemap and the data for search engines and social networks. The posts are written in `/admin`, in Markdown.

## Install it

```ts
// src/models.ts
import { AuthUser } from "@kevolution/sprout/auth";
import { BelongsTo } from "@kevolution/sprout/models/fields";
import { BlogPost } from "@kevolution/sprout-blog/models";

export class User extends AuthUser {
  static meta = { table: "user" };
}

export class Post extends BlogPost {
  static meta = { table: "post", label: "Post" };

  author = new BelongsTo(() => User);
}
```

```ts
// src/index.ts
import { blog } from "@kevolution/sprout-blog";

export default new Sprout().init({ urls, auth: {}, plugins: [blog({ title: "Notes" })], ui: { css } });
```

```css
/* The CSS of the app, with Tailwind. Without it, the pages are basic HTML. */
@import "@kevolution/sprout/ui/theme.css";
@import "@kevolution/sprout-blog/theme.css";
```

Then run `sprout makemigrations blog` and apply it. It only adds tables.

## Options

- `path`: `/blog` by default.
- `title` and `description`, for the list, search engines and feed readers.
- `origin`, such as `https://example.com`, if the app answers in several domains.
- `layout(view, c, content)` puts the pages in the layout of the app.

## Publishing

A post without a date is a draft, and one with a future date appears by itself when the time comes. Whoever has the permission `post.update` can see them before, at their address. To write, a role needs `admin.access`, `post.view`, `post.create` and `post.update`.

To show posts in other pages, start at `Post.published()`, which leaves out the drafts:

```tsx
const posts = await Post.published().with("author", "category").list({}, { sort: "-publishedAt", limit: 3 });

<PostList posts={posts} view={this} />;
```

To change how they are managed, extend its admin:

```tsx
// src/admin.tsx
import { BlogPostAdmin } from "@kevolution/sprout-blog/admin";

export class PostAdmin extends BlogPostAdmin {
  static meta = { model: Post, columns: ["title", "publishedAt"] };
}
```
