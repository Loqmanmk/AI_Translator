import type { HistoryItem } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { TrashIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { DEPARTURE_ROW } from "@/features/history/components/departures";
import { formatRelativeTime } from "@/lib/time";

const SNIPPET_LENGTH = 40;

interface HistoryEntryProps {
  item: HistoryItem;
  now: Date;
  onRestore: (item: HistoryItem) => void;
  onDelete: (id: number) => void;
  isDeleting: boolean;
}

function snippet(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_LENGTH ? `${flat.slice(0, SNIPPET_LENGTH)}…` : flat;
}

/** One remembered translation as a departures row: route, texts, time and actions. */
export function HistoryEntry({ item, now, onRestore, onDelete, isDeleting }: HistoryEntryProps) {
  const source = item.source_lang ?? item.detected_source_lang ?? "auto";
  const name = snippet(item.text);

  return (
    <li className={`${DEPARTURE_ROW} py-3`}>
      <span className="font-instrument text-sm font-semibold tracking-wider text-ink">
        {source.toUpperCase()} › {item.target_lang.toUpperCase()}
      </span>
      <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">
        <p dir="auto" className="truncate text-sm text-ink-muted">
          {item.text}
        </p>
        <p lang={item.target_lang} dir="auto" className="truncate text-sm font-medium text-ink">
          {item.translated_text}
        </p>
      </div>
      <time
        dateTime={item.created_at}
        className="justify-self-end font-instrument text-xs text-ink-subtle tabular-nums sm:justify-self-start"
      >
        {formatRelativeTime(new Date(item.created_at), now)}
      </time>
      <div className="row-span-2 flex items-center gap-1 sm:row-span-1">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onRestore(item);
          }}
          aria-label={`Restore: ${name}`}
        >
          Restore
        </Button>
        <IconButton
          label={`Delete: ${name}`}
          onClick={() => {
            onDelete(item.id);
          }}
          disabled={isDeleting}
          className="hover:text-danger"
        >
          <TrashIcon className="size-4" />
        </IconButton>
      </div>
    </li>
  );
}
