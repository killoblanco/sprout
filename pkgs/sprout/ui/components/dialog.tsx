import { createContext, useContext, useId, type PropsWithChildren } from "hono/jsx";
import { Button, type ButtonStyle } from "./button";
import { classes, type Props } from "./props";

const DialogId = createContext("");

/**
 * A `<dialog>` that opens without JavaScript, in browsers from 2025 on (Safari 26.2, Firefox 144, Chrome 135).
 * If an action can only be done from here, older ones can't do it.
 */
export const Dialog = ({ children }: PropsWithChildren) => <DialogId.Provider value={useId()}>{children}</DialogId.Provider>;

type TriggerProps = Props<"button"> & ButtonStyle;

export const DialogTrigger = (props: TriggerProps) => (
  <Button type="button" command="show-modal" commandfor={useContext(DialogId)} aria-haspopup="dialog" {...props} />
);

export const DialogContent = ({ class: extra, ...props }: Props<"dialog">) => {
  const id = useContext(DialogId);
  return (
    <dialog
      id={id}
      closedby="any"
      aria-labelledby={`${id}-title`}
      class={classes(
        // Without `display`, which would show it while it is closed.
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overscroll-contain rounded-lg border border-border",
        "space-y-4 bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-black/60",
        extra,
      )}
      {...props}
    />
  );
};

/** Names the dialog, so it always needs one. */
export const DialogTitle = ({ class: extra, ...props }: Props<"h2">) => (
  <h2 id={`${useContext(DialogId)}-title`} class={classes("text-lg font-semibold text-balance break-words", extra)} {...props} />
);

export const DialogFooter = ({ class: extra, ...props }: Props<"div">) => (
  <div class={classes("flex flex-wrap justify-end gap-2", extra)} {...props} />
);

export const DialogClose = ({ variant = "outline", ...props }: TriggerProps) => (
  <Button type="button" command="close" commandfor={useContext(DialogId)} variant={variant} {...props} />
);
