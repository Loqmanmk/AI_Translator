import { OfflineIcon } from "@/components/ui/Icon";

/** Explains why translating is disabled while the browser is offline. */
export function OfflineBanner() {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-control border border-border bg-surface-muted px-4 py-3 text-sm text-ink"
    >
      <OfflineIcon className="size-5 text-ink-muted" />
      <p>You're offline. Translation will work again when you're back online.</p>
    </div>
  );
}
