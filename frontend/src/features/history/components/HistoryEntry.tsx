import type { HistoryItem } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { TrashIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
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

/** One remembered translation: language pair, when, source and result, and its actions. */
export function HistoryEntry({ item, now, onRestore, onDelete, isDeleting }: HistoryEntryProps) {
  const source = item.source_lang ?? item.detected_source_lang ?? "auto";
  const name = snippet(item.text);

  return (
    <li className="flex flex-col gap-2 rounded-panel border border-border bg-surface p-4 shadow-panel transition-colors hover:border-border-strong">
      <div className="flex items-center justify-between gap-2 text-xs text-ink-subtle">
        <span className="font-mono uppercase">
          {source} → {item.target_lang}
        </span>
        <time dateTime={item.created_at}>{formatRelativeTime(new Date(item.created_at), now)}</time>
      </div>
      <p className="line-clamp-2 text-sm break-words text-ink-muted">{item.text}</p>
      <p lang={item.target_lang} className="line-clamp-2 text-sm font-medium break-words text-ink">
        {item.translated_text}
      </p>
      <div className="mt-auto flex items-center justify-between pt-1">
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
