import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

interface IconButtonProps extends Omit<ComponentProps<"button">, "aria-label"> {
  /** Accessible name, also shown as a tooltip. Required: the visible part may be an icon only. */
  label: string;
  /** "icon": a bare square icon button. "chip": a pill with an icon and a short visible word. */
  variant?: "icon" | "chip";
  /** Chip only: lit in the signal colour while its action is running (e.g. listening). */
  active?: boolean;
}

const VARIANTS = {
  icon: "size-10 rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink active:scale-95",
  chip:
    "h-10 gap-2 rounded-full bg-surface px-4 font-instrument text-sm font-semibold text-ink " +
    "shadow-well hover:bg-surface-muted active:translate-y-px",
} as const;

export function IconButton({
  label,
  variant = "icon",
  active = false,
  type = "button",
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        "transition-[color,background-color,box-shadow,transform]",
        "disabled:pointer-events-none disabled:opacity-40",
        VARIANTS[variant],
        active && "bg-spoken text-spoken-ink shadow-spoken hover:bg-spoken",
        className,
      )}
      {...props}
    />
  );
}
