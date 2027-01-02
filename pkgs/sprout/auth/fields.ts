import { z } from "zod";
import { text } from "drizzle-orm/sqlite-core";
import { field, TextField } from "../models/fields";
import Field from "../models/fields/field";

/** Better Auth looks for emails in lower case. */
export const EmailField = field(
  class EmailField extends TextField.base {
    override schema() {
      return z.email().toLowerCase() as unknown as z.ZodString;
    }

    override attributes() {
      return { ...super.attributes(), type: "email" };
    }
  },
);

export const PasswordField = field(
  class PasswordField extends TextField.base {
    override readonly secret = true;

    override attributes() {
      return { ...super.attributes(), type: "password", autocomplete: "new-password" };
    }
  },
);

/** Several values without commas, stored together as JSON. */
export const ListField = field(
  class ListField extends Field<string[]> {
    override readonly multiple = true;

    schema() {
      return z.array(z.string());
    }

    column(name: string) {
      return text(name, { mode: "json" });
    }

    override attributes() {
      return {};
    }

    override parse(value: string) {
      return value.split(",");
    }

    override format(values: string[]) {
      return values.join(",");
    }

    override display(values: string[]) {
      return values.join(", ");
    }
  },
);
