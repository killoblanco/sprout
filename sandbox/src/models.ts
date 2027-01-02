import { AuthUser } from "@kevolution/sprout/auth";
import { BelongsTo } from "@kevolution/sprout/models/fields";
import { BlogPost } from "@kevolution/sprout-blog/models";

export class User extends AuthUser {
  static meta = { table: "user", label: "Usuario" };
}

export class Post extends BlogPost {
  static meta = { table: "post", label: "Entrada" };

  author = new BelongsTo(() => User, { label: "Autor" });
}
