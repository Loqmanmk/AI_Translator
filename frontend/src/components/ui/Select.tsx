import { useId, type ComponentProps } from "react";

import { ChevronDownIcon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

interface SelectProps extends ComponentProps<"select"> {
  label: string;
}

/** A native select (best keyboard, screen-reader and mobile support) with our styling. */
export function Select({ label, id, className, children, ...props }: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        htmlFor={selectId}
        className="font-instrument text-xs font-semibold tracking-wide text-ink-muted"
      >
        {label}
      </label>
      <div className="relative">
        <select
          id={selectId}
          className={cn(
            "h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-key border",
            "border-border bg-surface pr-10 pl-3.5 text-sm font-medium text-ink shadow-xs",
            "transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-60",
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-subtle" />
      </div>
    </div>
  );
}
