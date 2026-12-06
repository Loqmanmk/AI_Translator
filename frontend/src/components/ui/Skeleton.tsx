import { cn } from "@/lib/cn";

const LINE_WIDTHS = ["w-11/12", "w-full", "w-9/12", "w-10/12", "w-7/12"] as const;

/** Placeholder lines shaped like text, shown while content loads. */
export function SkeletonLines({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <div
          key={index}
          className={cn(
            "h-4 animate-shimmer rounded-full bg-surface-muted",
            LINE_WIDTHS[index % LINE_WIDTHS.length],
          )}
        />
      ))}
    </div>
  );
}

/** A block placeholder, e.g. for a control that is still loading. */
export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-shimmer rounded-control bg-surface-muted", className)}
    />
  );
}
