import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

interface IconButtonProps extends Omit<ComponentProps<"button">, "aria-label"> {
  /** Accessible name, also shown as a tooltip. Required: the button has no visible text. */
  label: string;
}

export function IconButton({ label, type = "button", className, ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-control text-ink-muted",
        "transition-[color,background-color,transform] hover:bg-surface-muted hover:text-ink",
        "active:scale-95 disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
      {...props}
    />
  );
}
