import { useState } from "react";

import type { Language } from "@/api/schemas";
import { SwapIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import {
  ConversationSide,
  type ConversationSideProps,
} from "@/features/conversation/components/ConversationSide";
import { TurnLog } from "@/features/conversation/components/TurnLog";
import { useConversation } from "@/features/conversation/useConversation";
import {
  type Side,
  useConversationLanguages,
} from "@/features/conversation/useConversationLanguages";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useOnlineStatus } from "@/lib/useOnlineStatus";
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

/** Phones lie flat between two people: the far half is turned to face the other person. */
const PHONE_QUERY = "(max-width: 767px)";
const SERVICE_NOTE = "Voice is recognised by your browser's speech service.";
const NO_VOICE_NOTE = "Voice needs Chrome, Edge or Safari. You can type instead.";

export interface ConversationPanelProps {
  /** Engine chosen in the header (null means automatic). */
  provider: string | null;
  languages: readonly Language[] | undefined;
  /** The Translate screen's pair, used to seed the conversation's own pair once. */
  defaults: { source: string; target: string };
}

/** Face-to-face conversation: two people, each speaking their own language. */
export function ConversationPanel({ provider, languages, defaults }: ConversationPanelProps) {
  const pair = useConversationLanguages(languages, defaults);
  const talk = useConversation({
    provider,
    languages: { a: pair.a, b: pair.b },
    available: languages,
  });
  const online = useOnlineStatus();
  const phone = useMediaQuery(PHONE_QUERY);
  const reducedMotion = usePrefersReducedMotion();
  const [sideBySide, setSideBySide] = useState(false);
  const nameOf = (code: string) =>
    languages?.find((language) => language.code === code)?.name ?? code;
  const busy = talk.pending !== null || talk.reading !== null || !online;
  const locked = busy || talk.listening !== null;

  const sideProps = (side: Side): ConversationSideProps => {
    const language = side === "a" ? pair.a : pair.b;
    const other: Side = side === "a" ? "b" : "a";
    const listening = talk.listening === side;
    const voiceOff = !talk.voiceInput || talk.typedOnly[side];
    return {
      language,
      languageName: nameOf(language),
      languages,
      onLanguageChange: (code) => {
        pair.setLanguage(side, code);
      },
      mic: {
        supported: !voiceOff,
        listening,
        disabled: busy || (talk.listening !== null && !listening),
        onClick: () => {
          talk.listen(side);
        },
      },
      heard: listening
        ? talk.interim
        : (talk.turns.findLast((turn) => turn.from === side)?.original ?? ""),
      incoming: talk.latest[side],
      waiting: talk.pending === other,
      reading: talk.reading === side,
      spokenWord: talk.spokenWord,
      animate: !reducedMotion,
      problem: talk.problem?.side === side ? talk.problem : null,
      onRetry: talk.retry,
      noVoice: talk.noVoice === side,
      locked,
      typed: {
        shown: voiceOff,
        enabled: !locked,
        onSend: (text) => {
          talk.send(side, text);
        },
      },
      onStop: talk.stopReading,
    };
  };

  return (
    <section aria-label="Conversation" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
        <p>{talk.voiceInput ? SERVICE_NOTE : NO_VOICE_NOTE}</p>
        {phone && (
          <button
            type="button"
            aria-pressed={sideBySide}
            onClick={() => {
              setSideBySide((current) => !current);
            }}
            className="rounded-full bg-surface px-4 py-2 font-instrument font-semibold text-ink shadow-well"
          >
            Side by side
          </button>
        )}
      </div>
      <div className="flex flex-col-reverse gap-3 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="conversation-side">
          <ConversationSide {...sideProps("a")} />
        </div>
        <IconButton
          label="Swap languages"
          onClick={pair.swap}
          disabled={locked}
          className="self-center border border-border bg-surface"
        >
          <SwapIcon className="size-4" />
        </IconButton>
        <div className="conversation-side" data-rotated={phone && !sideBySide}>
          <ConversationSide {...sideProps("b")} />
        </div>
      </div>
      <TurnLog turns={talk.turns} onStartOver={talk.startOver} />
    </section>
  );
}
