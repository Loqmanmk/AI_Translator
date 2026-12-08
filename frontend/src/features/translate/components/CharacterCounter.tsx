import { MAX_TEXT_LENGTH } from "@/api/schemas";
import { cn } from "@/lib/cn";
import { formatCount } from "@/lib/text";

interface CharacterCounterProps {
  id: string;
  count: number;
}

/** "1,240 / 5,000", with an explanation once the limit is exceeded. */
export function CharacterCounter({ id, count }: CharacterCounterProps) {
  const over = count - MAX_TEXT_LENGTH;

  return (
    <p
      id={id}
      className={cn(
        "font-instrument text-xs tabular-nums",
        over > 0 ? "text-danger" : "text-ink-subtle",
      )}
    >
      {formatCount(count)} / {formatCount(MAX_TEXT_LENGTH)}
      {over > 0 && (
        <span className="ml-2 font-sans">
          {formatCount(over)} {over === 1 ? "character" : "characters"} over the limit
        </span>
      )}
    </p>
  );
}
