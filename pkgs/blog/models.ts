import type { AuthUser } from "@kevolution/sprout/auth";
import { type Filter, Model, type ModelClass, type Query } from "@kevolution/sprout/models";
import { BelongsTo, DateTimeField, field, TextField } from "@kevolution/sprout/models/fields";
import { text } from "./messages";

/** "¡Hola, Perú!" is "hola-peru". Other alphabets keep their letters. */
export const slugify = (title: string): string =>
  title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");

/** The end of a URL. What people write is turned into one. */
export const SlugField = field(
  class SlugField extends TextField.base {
    override schema() {
      return super.schema().regex(/^[\p{L}\p{M}\p{N}]+(-[\p{L}\p{M}\p{N}]+)*$/u);
    }

    override parse(written: string) {
      return slugify(written) || written;
    }
  },
);

/** The address of an image: complete, or a path of the same site. */
const ImageField = field(
  class ImageField extends TextField.base {
    override schema() {
      return super.schema().regex(/^(https?:\/\/|\/(?!\/))\S+$/);
    }
  },
);

export class Category extends Model {
  static meta = { table: "blog_category", label: text("category") };

  name = new TextField({ unique: true, min: 1, max: 80, label: text("name") });
  slug = new SlugField({ unique: true, max: 100, label: text("slug"), help: text("slugHelp") });

  override toString() {
    return this.name;
  }
}

/**
 * Base of the posts of an app, which can add its own fields:
 *
 *     export class Post extends BlogPost {
 *       static meta = { table: "post" };
 *       author = new BelongsTo(() => User);
 *     }
 */
export abstract class BlogPost extends Model {
  title = new TextField({ min: 1, max: 200, label: text("title") });
  slug = new SlugField({ unique: true, max: 100, label: text("slug"), help: text("slugHelp") });
  summary = new TextField({ null: true, max: 300, multiline: true, label: text("summary"), help: text("summaryHelp") });
  /** Markdown. */
  body = new TextField({ max: 100_000, multiline: true, label: text("body"), help: text("bodyHelp") });
  cover = new ImageField({ null: true, max: 500, label: text("cover"), help: text("coverHelp") });
  coverAlt = new TextField({ null: true, max: 200, label: text("coverAlt"), help: text("coverAltHelp") });
  category = new BelongsTo(() => Category, { null: true, label: text("category") });
  /** Null is a draft, and the future is a scheduled post. */
  publishedAt = new DateTimeField({ null: true, label: text("publishedAt"), help: text("publishedAtHelp") });
  updatedAt = new DateTimeField({ default: () => new Date(), label: text("updatedAt") });

  /** Declare it in your model: `author = new BelongsTo(() => User)`. */
  abstract author: AuthUser;

  /** The ones that anyone can read. Everything public starts here, so a draft can't appear by mistake. */
  static published<T extends BlogPost>(this: ModelClass<T>): Query<T> {
    const published: Filter<BlogPost> = { publishedAt: { lte: new Date() } };
    return (this as unknown as { where(filter: Filter<BlogPost>): Query<T> }).where(published);
  }

  override async save(): Promise<void> {
    this.updatedAt = new Date();
    await super.save();
  }

  override toString() {
    return this.title;
  }
}

export type PostModel = ModelClass<BlogPost> & typeof BlogPost;
