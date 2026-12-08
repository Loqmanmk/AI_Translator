import { OfflineIcon } from "@/components/ui/Icon";

/** Explains why translating is disabled while the browser is offline. */
export function OfflineBanner() {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-surface bg-surface px-4 py-3 text-sm text-ink shadow-well"
    >
      <span aria-hidden="true" className="signal-led shrink-0" />
      <OfflineIcon className="size-5 text-ink-muted" />
      <p>You're offline. Translation will work again when you're back online.</p>
    </div>
  );
}
