import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { TextArea } from "@/components/ui/TextArea";
import { CharacterCounter } from "@/features/translate/components/CharacterCounter";
import { shortcutModifierLabel } from "@/features/translate/hooks/useSubmitShortcut";

interface SourcePanelProps {
  text: string;
  onTextChange: (text: string) => void;
  characterCount: number;
  isOverLimit: boolean;
  onClear: () => void;
  onTranslate: () => void;
  canTranslate: boolean;
  isTranslating: boolean;
}

export function SourcePanel(props: SourcePanelProps) {
  const textId = useId();
  const counterId = useId();

  return (
    <section
      aria-label="Text to translate"
      className="flex flex-col rounded-panel border border-border bg-surface shadow-panel transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15"
    >
      <label htmlFor={textId} className="sr-only">
        Text to translate
      </label>
      <TextArea
        id={textId}
        value={props.text}
        onChange={(event) => {
          props.onTextChange(event.target.value);
        }}
        placeholder="Type or paste text…"
        aria-describedby={counterId}
        aria-invalid={props.isOverLimit}
        spellCheck
        className="min-h-44 flex-1 px-5 pt-4 pb-2 sm:min-h-64"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5">
        <div className="flex min-h-10 items-center gap-1">
          {props.text.length > 0 && (
            <IconButton label="Clear text" onClick={props.onClear}>
              <CloseIcon className="size-4" />
            </IconButton>
          )}
          <span className="px-2">
            <CharacterCounter id={counterId} count={props.characterCount} />
          </span>
        </div>
        <Button
          size="lg"
          onClick={props.onTranslate}
          disabled={!props.canTranslate}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          className="max-sm:w-full"
        >
          {props.isTranslating ? "Translating…" : "Translate"}
          <kbd className="hidden rounded border border-current/30 px-1.5 font-mono text-xs opacity-80 sm:inline">
            {shortcutModifierLabel()} ↵
          </kbd>
        </Button>
      </div>
    </section>
  );
}
