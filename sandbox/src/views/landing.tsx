import { Button } from "@kevolution/sprout/ui";
import { View } from "@kevolution/sprout/views";
import { PostList } from "@kevolution/sprout-blog";
import type { Context } from "hono";
import { Post } from "../models";
import { pagina } from "./layout";

export class LandingPage extends View {
  static meta = { title: "Sprout" };

  async render(c: Context) {
    const posts = await Post.published().with("author", "category").list({}, { sort: "-publishedAt", limit: 3 });
    return pagina(
      this,
      c,
      <>
        <div class="grid gap-3">
          <h1 class="text-3xl font-semibold text-balance">Hello, Sprout!</h1>
          <p class="text-pretty text-muted-foreground">
            Un framework web para Cloudflare Workers. Este sitio es su ejemplo: un blog hecho con el plugin{" "}
            <code translate="no">@kevolution/sprout-blog</code>.
          </p>
        </div>
        {posts.length > 0 ? (
          <>
            <PostList posts={posts} view={this} />
            <Button href="/blog" variant="outline" class="justify-self-start">
              Ver todas las entradas
            </Button>
          </>
        ) : (
          <p class="text-muted-foreground">Todavía no hay entradas.</p>
        )}
      </>,
    );
  }
}
