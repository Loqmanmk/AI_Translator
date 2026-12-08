import type { Translation } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { AlertIcon, CopyIcon, RetryIcon, SpeakerIcon, StopIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { FlipBoard } from "@/features/translate/board/FlipBoard";
import { providerShortName } from "@/features/translate/providers";

export type ResultStatus = "idle" | "pending" | "success" | "error";

/** Tiles that shimmer in the first row while the board waits for a translation. */
const SEARCHING_TILES = 10;

interface ResultPanelProps {
  status: ResultStatus;
  translation: Translation | undefined;
  /** Language of the translated text (for `lang` and text-to-speech). */
  language: string;
  detectedLanguageName: string | null;
  /** Restored from history: there is no response time to show. */
  fromHistory: boolean;
  /** Flip the result in (new results only, and only without reduced motion). */
  animate: boolean;
  /** Word being spoken by Listen, highlighted on the board. */
  spokenWord: number | null;
  errorMessage: string | null;
  isSlow: boolean;
  onRetry: () => void;
  onCopy: () => void;
  listen: {
    available: boolean;
    /** Temporarily off (e.g. while dictating), without changing its name. */
    paused: boolean;
    speaking: boolean;
    unavailableReason: string;
    onToggle: () => void;
  };
}

export function ResultPanel(props: ResultPanelProps) {
  return (
    <section aria-label="Translation" className="flex flex-col gap-3">
      <div
        aria-live="polite"
        aria-busy={props.status === "pending"}
        className="min-h-40 rounded-surface bg-board p-4 text-tile-ink shadow-board sm:min-h-48 sm:p-5"
      >
        <ResultBody {...props} />
      </div>
      {props.status === "success" && props.translation && (
        <ResultFooter {...props} translation={props.translation} />
      )}
    </section>
  );
}

function Searching({ isSlow }: { isSlow: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <span className="sr-only">Translating…</span>
      <div aria-hidden="true" className="flap-board flap-row">
        {Array.from({ length: SEARCHING_TILES }, (_, i) => (
          <span key={i} className="flap-tile animate-shimmer" />
        ))}
      </div>
      {isSlow && <p className="text-sm text-board-ink-muted">Taking longer than usual…</p>}
    </div>
  );
}

function ResultBody(props: ResultPanelProps) {
  const { status, translation, errorMessage, onRetry } = props;
  if (status === "pending") return <Searching isSlow={props.isSlow} />;
  if (status === "error") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="flex items-start gap-2">
          <AlertIcon className="mt-0.5 text-signal" />
          {errorMessage ?? "We couldn't translate that. Please try again."}
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RetryIcon className="size-4" />
          Try again
        </Button>
      </div>
    );
  }
  if (status === "success" && translation) {
    return (
      <FlipBoard
        text={translation.translated_text}
        language={props.language}
        animate={props.animate}
        highlightedWord={props.listen.speaking ? props.spokenWord : null}
      />
    );
  }
  return <p className="text-display text-board-ink-muted">Your translation will appear here.</p>;
}

function ResultFooter(props: ResultPanelProps & { translation: Translation }) {
  const { translation, detectedLanguageName, listen } = props;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
        {detectedLanguageName && (
          <span className="font-medium text-signal-text">Detected: {detectedLanguageName}</span>
        )}
        <span>
          {providerShortName(translation.provider)} ·{" "}
          {props.fromHistory ? (
            "from history"
          ) : (
            <span className="tabular-nums">{translation.latency_ms} ms</span>
          )}
        </span>
      </p>
      <div className="ml-auto flex items-center gap-2">
        <IconButton
          label={
            listen.available
              ? listen.speaking
                ? "Stop listening"
                : "Listen"
              : listen.unavailableReason
          }
          onClick={listen.onToggle}
          disabled={!listen.available || listen.paused}
          aria-pressed={listen.speaking}
          variant="chip"
          active={listen.speaking}
        >
          {listen.speaking ? <StopIcon className="size-4" /> : <SpeakerIcon className="size-4" />}
          <span>{listen.speaking ? "Stop" : "Listen"}</span>
        </IconButton>
        <IconButton label="Copy translation" onClick={props.onCopy} variant="chip">
          <CopyIcon className="size-4" />
          <span>Copy</span>
        </IconButton>
      </div>
    </div>
  );
}
