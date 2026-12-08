import { useId } from "react";

import { Button } from "@/components/ui/Button";
import type { Turn } from "@/features/conversation/conversationState";

interface TurnLogProps {
  turns: readonly Turn[];
  onStartOver: () => void;
}

/** Everything said so far, both languages per turn; kept only until Start over. */
export function TurnLog({ turns, onStartOver }: TurnLogProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="font-instrument text-xl font-semibold tracking-tight">
          Conversation so far
        </h2>
        {turns.length > 0 && (
          <Button variant="secondary" size="sm" onClick={onStartOver}>
            Start over
          </Button>
        )}
      </div>
      {turns.length === 0 ? (
        <p className="rounded-surface border border-dashed border-border-strong px-6 py-6 text-center text-sm text-ink-muted">
          Your conversation will appear here.
        </p>
      ) : (
        <ol className="divide-y divide-border/70 overflow-hidden rounded-surface bg-surface shadow-well">
          {turns.map((turn) => (
            <li key={turn.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:gap-4">
              <span className="w-20 shrink-0 font-instrument text-sm font-semibold tracking-wider">
                {turn.sourceLang.toUpperCase()} › {turn.targetLang.toUpperCase()}
              </span>
              <div className="min-w-0">
                <p lang={turn.sourceLang} dir="auto" className="text-sm text-ink-muted">
                  {turn.original}
                </p>
                <p lang={turn.targetLang} dir="auto" className="text-sm font-medium text-ink">
                  {turn.translated}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
