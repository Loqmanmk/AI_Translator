import { type SyntheticEvent, useId, useState } from "react";

import type { Language } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { AlertIcon, RetryIcon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import type { Problem, Turn } from "@/features/conversation/conversationState";
import { speakWordFor } from "@/features/conversation/speakWords";
import { FlipBoard } from "@/features/translate/board/FlipBoard";
import { MicButton } from "@/features/voice/MicButton";

export interface ConversationSideProps {
  language: string;
  languageName: string;
  languages: readonly Language[] | undefined;
  onLanguageChange: (code: string) => void;
  /** A turn is under way: languages cannot change until it lands. */
  locked: boolean;
  mic: { supported: boolean; listening: boolean; disabled: boolean; onClick: () => void };
  /** What this person is saying (live) or last said, in their own language. */
  heard: string;
  /** The newest message for this person, already in their language. */
  incoming: Turn | undefined;
  waiting: boolean;
  reading: boolean;
  spokenWord: number | null;
  animate: boolean;
  problem: Problem | null;
  onRetry: () => void;
  noVoice: boolean;
  typed: { shown: boolean; enabled: boolean; onSend: (text: string) => void };
  onStop: () => void;
}

function Incoming({ incoming, waiting, reading, spokenWord, animate }: ConversationSideProps) {
  if (waiting) return <p className="text-board-ink-muted">Translating…</p>;
  if (!incoming) return <p className="text-board-ink-muted">Their words will appear here.</p>;
  return (
    <FlipBoard
      key={incoming.id}
      text={incoming.translated}
      language={incoming.targetLang}
      animate={animate}
      highlightedWord={reading ? spokenWord : null}
    />
  );
}

function TypedTurn({ typed }: Pick<ConversationSideProps, "typed">) {
  const inputId = useId();
  const [text, setText] = useState("");
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    typed.onSend(text);
    setText("");
  };
  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <label htmlFor={inputId} className="font-instrument text-xs font-semibold text-ink-muted">
          Type instead
        </label>
        <input
          id={inputId}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
          dir="auto"
          className="h-11 rounded-key border border-border bg-surface px-3.5 text-ink"
        />
      </div>
      <Button type="submit" disabled={!typed.enabled || !text.trim()}>
        Send
      </Button>
    </form>
  );
}

/**
 * One person's half of the table: their language, their mic, what they said, and the
 * other person's words translated for them on the flip board.
 */
export function ConversationSide(props: ConversationSideProps) {
  const { language, languageName, mic, problem } = props;
  const hint = speakWordFor(language);
  return (
    <section
      aria-label={`${languageName} side`}
      className="instrument flex h-full flex-col gap-4 rounded-panel p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-44">
          <Select
            label="Language"
            value={language}
            disabled={props.locked}
            onChange={(event) => {
              props.onLanguageChange(event.target.value);
            }}
          >
            {props.languages?.map((option) => (
              <option key={option.code} value={option.code}>
                {option.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col items-end gap-1">
          {mic.supported && <MicButton size="lg" label={`Speak ${languageName}`} {...mic} />}
          {mic.supported && hint && (
            <span lang={language} aria-hidden="true" className="text-sm text-ink-muted">
              {hint}
            </span>
          )}
        </div>
      </div>
      {props.heard && (
        <p lang={language} dir="auto" className="text-ink-muted italic">
          {props.heard}
        </p>
      )}
      <div
        aria-live="polite"
        className="min-h-32 flex-1 rounded-surface bg-board p-4 text-tile-ink shadow-board"
      >
        <Incoming {...props} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {props.noVoice && (
          <p className="text-ink-muted">No voice for {languageName} on this device</p>
        )}
        {props.reading && (
          <Button variant="secondary" size="sm" onClick={props.onStop} className="ml-auto">
            Stop
          </Button>
        )}
      </div>
      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <AlertIcon className="size-5 text-signal" />
          <p className="flex-1">{problem.message}</p>
          {problem.canRetry && (
            <Button variant="secondary" size="sm" onClick={props.onRetry}>
              <RetryIcon className="size-4" />
              Try again
            </Button>
          )}
        </div>
      )}
      {props.typed.shown && <TypedTurn typed={props.typed} />}
    </section>
  );
}
