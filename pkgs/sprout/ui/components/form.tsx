import type { FormField } from "../../forms";
import { classes, focusRing, type Props } from "./props";

// 16px on phones: with less, iOS zooms in when the field gets the focus.
const control = classes(
  "w-full min-w-0 rounded-md border border-input bg-background px-3 text-base text-foreground shadow-xs md:text-sm",
  "placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
  focusRing,
);

/** As text, because Hono leaves out the attributes that are `false`. */
const noSpellcheck = { spellcheck: "false" } as {};

export const Input = ({ class: extra, ...props }: Props<"input">) => (
  <input class={classes(control, "h-9", extra)} {...(props.type === "email" && noSpellcheck)} {...props} />
);

export const Textarea = ({ class: extra, ...props }: Props<"textarea">) => (
  <textarea class={classes(control, "min-h-20 py-2", extra)} {...props} />
);

export const Select = ({ class: extra, ...props }: Props<"select">) => (
  <select class={classes(control, "h-9", extra)} {...props} />
);

/** Put it inside its `Label`, so both can be pressed. */
export const Checkbox = ({ class: extra, ...props }: Props<"input">) => (
  <input type="checkbox" class={classes("size-4 shrink-0 accent-primary", focusRing, extra)} {...props} />
);

export const Label = ({ class: extra, ...props }: Props<"label">) => (
  <label class={classes("flex items-center gap-2 text-sm font-medium", extra)} {...props} />
);

const Choices = ({ field, autofocus }: { field: FormField; autofocus: boolean }) => {
  const { id, "aria-describedby": describedBy } = field.attributes;
  const choices = field.choices ?? [];
  const groups = Map.groupBy(choices, ({ group }) => group);
  return (
    <fieldset id={String(id)} aria-describedby={describedBy} class="grid min-w-0 gap-3 rounded-md border border-border p-4">
      <legend class="px-1 text-sm font-medium">{field.label}</legend>
      {[...groups].map(([group, members]) => (
        <div class="grid gap-2">
          {group && <p class="text-sm text-muted-foreground">{group}</p>}
          <div class="flex flex-wrap gap-x-6 gap-y-2">
            {members.map((choice) => (
              <Label class="font-normal">
                <Checkbox
                  name={field.name}
                  value={choice.value}
                  checked={choice.selected}
                  autofocus={autofocus && choice === choices[0]}
                />
                {/* Alone, "View" doesn't say of what. */}
                <span class="min-w-0 break-words">
                  {group && <span class="sr-only">{group}: </span>}
                  {choice.label}
                </span>
              </Label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
};

const Control = ({ field, autofocus }: { field: FormField; autofocus: boolean }) => {
  if (field.multiline) {
    return (
      <Textarea {...field.attributes} rows={Number(field.attributes.maxlength ?? Infinity) > 1000 ? 16 : 3} autofocus={autofocus}>
        {field.value}
      </Textarea>
    );
  }
  if (!field.choices) return <Input {...field.attributes} autofocus={autofocus} />;
  return (
    <Select {...field.attributes} autofocus={autofocus}>
      <option value="">—</option>
      {field.choices.map(({ value, label, selected }) => (
        <option value={value} selected={selected}>
          {label}
        </option>
      ))}
    </Select>
  );
};

/** A field of a form with its label, its help and its errors. */
export const Field = ({ field, autofocus = false }: { field: FormField; autofocus?: boolean }) => {
  const id = String(field.attributes.id);
  return (
    <div class="grid gap-2">
      {field.multiple ? (
        <Choices field={field} autofocus={autofocus} />
      ) : field.attributes.type === "checkbox" ? (
        <Label>
          <Checkbox {...field.attributes} autofocus={autofocus} />
          {field.label}
        </Label>
      ) : (
        <>
          <Label for={id}>{field.label}</Label>
          <Control field={field} autofocus={autofocus} />
        </>
      )}
      {field.help && (
        <p id={`${id}-help`} class="text-sm text-muted-foreground">
          {field.help}
        </p>
      )}
      {field.errors.length > 0 && (
        <p id={`${id}-errors`} class="text-sm font-medium text-destructive">
          {field.errors.join(". ")}
        </p>
      )}
    </div>
  );
};
