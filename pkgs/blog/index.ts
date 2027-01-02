import type { Plugin } from "@kevolution/sprout";
import { Hono } from "hono";
import { BlogPostAdmin, CategoryAdmin, paths } from "./admin";
import { BlogPost, type PostModel } from "./models";
import { type BlogOptions, viewsOf } from "./views";

export type { BlogOptions };
export { PostList } from "./views";

/**
 * A blog: its public pages, and its posts and categories in the admin. The app exports the model of the posts from
 * `src/models.ts`, as a class that extends `BlogPost`.
 */
export const blog = (options: BlogOptions = {}): Plugin => {
  const { path = "/blog" } = options;
  if (!/^(\/[\w-]+)+$/.test(path)) throw new Error(`The path of the blog is "${path}", which is not like "/blog"`);

  return ({ models }) => {
    const [Post, other] = models.filter((model) => model.prototype instanceof BlogPost) as unknown as PostModel[];
    if (!Post) throw new Error("The blog needs a model that extends BlogPost. Export it from src/models.ts");
    if (other) throw new Error(`Only one model can extend BlogPost, not ${Post.meta.table} and ${other.meta.table}`);
    paths.set(Post, path);

    const { Posts, CategoryPosts, PostPage, Feed, Sitemap } = viewsOf(Post, { ...options, path });
    const urls = new Hono();
    urls.get(path, Posts.handler);
    urls.get(`${path}/feed.xml`, Feed.handler);
    urls.get(`${path}/sitemap.xml`, Sitemap.handler);
    urls.get(`${path}/category/:slug`, CategoryPosts.handler);
    urls.get(`${path}/:slug`, PostPage.handler);

    class PostAdmin extends BlogPostAdmin {
      static override meta = { model: Post };
    }
    return { title: "Blog", urls, admin: { PostAdmin, CategoryAdmin } };
  };
};
