import { type AdminMeta, ModelAdmin } from "@kevolution/sprout/admin";
import { Form } from "@kevolution/sprout/forms";
import type { Row } from "@kevolution/sprout/models";
import { BooleanField } from "@kevolution/sprout/models/fields";
import { Badge } from "@kevolution/sprout/ui";
import type { Context } from "hono";
import { blogMessages, text } from "./messages";
import { type BlogPost, Category, SlugField, slugify } from "./models";

/** Where the posts of each model are, for the links of the admin. `blog()` fills it. */
export const paths = new WeakMap<object, string>();

export const postUrl = (path: string, slug: string) => `${path}/${encodeURIComponent(slug)}`;

/** Creates the address from the title when nobody writes one. */
abstract class SluggedAdmin extends ModelAdmin {
  /** The field that the address comes from. */
  protected abstract readonly source: string;
  /** What the form doesn't ask for, or asks for in another way. */
  protected readonly hidden: readonly string[] = ["slug"];

  protected override get fields() {
    return super.fields.filter((name) => !this.hidden.includes(name));
  }

  protected extra(record?: any): Record<string, any> {
    const options = { null: true, max: 100, default: record?.slug, label: text("slug"), help: text("slugHelp") } as const;
    return { slug: new SlugField.base(options) };
  }

  override createForm(c: Context, record?: any): Form {
    return new Form<any, any>(this.model, {
      fields: this.fields,
      extra: this.extra(record),
      save: (values, saved) => this.save(values, saved ?? null, c),
    });
  }

  override async save({ slug, ...values }: Record<string, unknown>, record: any, c: Context) {
    return super.save({ ...values, slug: slug ?? (await this.freeSlug(String(values[this.source]), record)) }, record, c);
  }

  private async freeSlug(title: string, record: { id: number } | null): Promise<string> {
    const base = slugify(title) || this.model.meta.table.replaceAll("_", "-");
    for (let n = 1; ; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      const [used] = await (this.model as any).list({ slug }, { limit: 1 });
      if (!used || used.id === record?.id) return slug;
    }
  }
}

/** Extend it with `static meta = { model: Post }` in `src/admin.tsx` to change how the posts are managed. */
export class BlogPostAdmin extends SluggedAdmin {
  static override meta: Partial<AdminMeta<any>> = {
    title: text("posts"),
    columns: ["title", "category", "author", "publishedAt"],
    search: ["title", "summary"],
    sort: "-updatedAt",
  };

  protected readonly source = "title";
  protected override readonly hidden = ["slug", "author", "updatedAt"];

  protected override extra(record?: Row<BlogPost>) {
    const publishNow = new BooleanField.base({ default: false, label: text("publishNow") });
    return { ...(record?.publishedAt ? {} : { publishNow }), ...super.extra(record) };
  }

  override save({ publishNow, ...values }: Record<string, unknown>, record: any, c: Context) {
    if (publishNow) values.publishedAt = new Date();
    if (!record) values.authorId = this.user.id;
    return super.save(values, record, c);
  }

  override extraColumns() {
    const messages = blogMessages(this.view.lang);
    const path = paths.get(this.model);
    return [
      {
        header: messages.state,
        cell: ({ slug, title, publishedAt }: Row<BlogPost>) => {
          const state = !publishedAt ? "draft" : publishedAt > new Date() ? "scheduled" : "published";
          const variants = { draft: "outline", scheduled: "secondary", published: "default" } as const;
          return (
            <span class="flex items-center gap-2 whitespace-nowrap">
              <Badge variant={variants[state]}>{messages[state]}</Badge>
              {path && (
                <a href={postUrl(path, slug)} class="rounded-sm underline-offset-4 hover:underline">
                  {messages[state === "published" ? "view" : "preview"]}
                  <span class="sr-only">: {title}</span>
                </a>
              )}
            </span>
          );
        },
      },
    ];
  }
}

export class CategoryAdmin extends SluggedAdmin {
  static override meta: Partial<AdminMeta<any>> = {
    model: Category,
    title: text("categories"),
    columns: ["name", "slug"],
    search: ["name"],
    sort: "name",
  };

  protected readonly source = "name";
}
