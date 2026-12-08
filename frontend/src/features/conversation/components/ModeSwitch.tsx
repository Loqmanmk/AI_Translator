import { type KeyboardEvent, useRef } from "react";

import type { Mode } from "@/features/conversation/useModePreference";
import { cn } from "@/lib/cn";

const OPTIONS: readonly { mode: Mode; label: string }[] = [
  { mode: "translate", label: "Translate" },
  { mode: "conversation", label: "Conversation" },
];
const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

interface ModeSwitchProps {
  mode: Mode;
  onChange: (mode: Mode) => void;
}

/** Two-way switch built as a radio group: Tab reaches it once, arrow keys move inside. */
export function ModeSwitch({ mode, onChange }: ModeSwitchProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = NEXT_KEYS.has(event.key) ? 1 : PREVIOUS_KEYS.has(event.key) ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + OPTIONS.length) % OPTIONS.length;
    const option = OPTIONS[next];
    if (!option) return;
    onChange(option.mode);
    buttons.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Mode"
      className="inline-flex w-fit gap-1 rounded-full bg-surface p-1 shadow-well"
    >
      {OPTIONS.map((option, index) => {
        const checked = option.mode === mode;
        return (
          <button
            key={option.mode}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => {
              onChange(option.mode);
            }}
            onKeyDown={(event) => {
              onKeyDown(event, index);
            }}
            className={cn(
              "h-9 rounded-full px-4 font-instrument text-sm font-semibold transition-colors",
              checked ? "bg-accent text-accent-contrast" : "text-ink-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
