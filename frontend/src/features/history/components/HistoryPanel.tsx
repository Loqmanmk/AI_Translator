import { useId } from "react";

import { useHistory } from "@/api/queries";
import type { HistoryItem } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { AlertIcon, HistoryIcon, RetryIcon } from "@/components/ui/Icon";
import { SkeletonBlock } from "@/components/ui/Skeleton";
import { DEPARTURE_ROW } from "@/features/history/components/departures";
import { HistoryEntry } from "@/features/history/components/HistoryEntry";
import { useHistoryActions } from "@/features/history/hooks/useHistoryActions";

const BOARD_CLASSES = "overflow-hidden rounded-surface bg-surface shadow-well";
const SKELETON_ROWS = 3;

interface HistoryPanelProps {
  onRestore: (item: HistoryItem) => void;
}

/** This browser's recent translations, with restore and delete. */
export function HistoryPanel({ onRestore }: HistoryPanelProps) {
  const headingId = useId();
  const history = useHistory();
  const actions = useHistoryActions();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="font-instrument text-xl font-semibold tracking-tight">
          Recent translations
        </h2>
        <p className="text-xs text-ink-subtle">Saved on this browser only · last 50</p>
      </div>
      <HistoryBody
        history={history}
        onRestore={onRestore}
        onDelete={actions.remove}
        deletingId={actions.deletingId}
      />
    </section>
  );
}

interface HistoryBodyProps {
  history: ReturnType<typeof useHistory>;
  onRestore: (item: HistoryItem) => void;
  onDelete: (id: number) => void;
  deletingId: number | undefined;
}

function HistoryBody({ history, onRestore, onDelete, deletingId }: HistoryBodyProps) {
  if (history.isPending) {
    return (
      <div className={`${BOARD_CLASSES} flex flex-col gap-3 p-4`} aria-busy="true">
        <span className="sr-only">Loading your recent translations…</span>
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <SkeletonBlock key={index} className="h-10 rounded-control" />
        ))}
      </div>
    );
  }
  if (history.isError) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-surface bg-danger-soft px-4 py-3 shadow-well"
      >
        <p className="flex items-center gap-2 text-sm text-ink">
          <AlertIcon className="size-5 text-danger" />
          We couldn't load your recent translations.
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void history.refetch()}
          aria-label="Try again to load your recent translations"
        >
          <RetryIcon className="size-4" />
          Try again
        </Button>
      </div>
    );
  }
  if (history.data.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-surface border border-dashed border-border-strong px-6 py-10 text-center">
        <HistoryIcon className="size-6 text-ink-subtle" />
        <p className="text-sm text-ink-muted">Your translations will show up here.</p>
      </div>
    );
  }
  const now = new Date();
  return (
    <div className={BOARD_CLASSES}>
      <div
        aria-hidden="true"
        className={`${DEPARTURE_ROW} border-b border-border/70 py-2 font-instrument text-xs font-semibold tracking-wider text-ink-subtle max-sm:hidden`}
      >
        <span>Route</span>
        <span>Text</span>
        <span>Time</span>
        <span />
      </div>
      <ul className="divide-y divide-border/70">
        {history.data.map((item) => (
          <HistoryEntry
            key={item.id}
            item={item}
            now={now}
            onRestore={onRestore}
            onDelete={onDelete}
            isDeleting={deletingId === item.id}
          />
        ))}
      </ul>
    </div>
  );
}
