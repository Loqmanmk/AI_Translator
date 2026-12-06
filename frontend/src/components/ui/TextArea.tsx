import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

/** Borderless text area meant to sit inside a panel (the panel draws the focus ring). */
export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "block w-full resize-none bg-transparent text-display text-ink",
        "placeholder:text-ink-subtle focus-visible:outline-none",
        className,
      )}
      {...props}
    />
  );
}
