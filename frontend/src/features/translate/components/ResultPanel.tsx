import type { Translation } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { AlertIcon, CopyIcon, RetryIcon, SpeakerIcon, StopIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { SkeletonLines } from "@/components/ui/Skeleton";
import { providerShortName } from "@/features/translate/providers";

export type ResultStatus = "idle" | "pending" | "success" | "error";

interface ResultPanelProps {
  status: ResultStatus;
  translation: Translation | undefined;
  /** Language of the translated text (for `lang` and text-to-speech). */
  language: string;
  detectedLanguageName: string | null;
  /** Restored from history: there is no response time to show. */
  fromHistory: boolean;
  errorMessage: string | null;
  isSlow: boolean;
  onRetry: () => void;
  onCopy: () => void;
  listen: {
    available: boolean;
    speaking: boolean;
    unavailableReason: string;
    onToggle: () => void;
  };
}

export function ResultPanel(props: ResultPanelProps) {
  return (
    <section
      aria-label="Translation"
      className="flex min-h-56 flex-col rounded-panel border border-border bg-surface-muted/60 shadow-panel sm:min-h-[19.5rem]"
    >
      <div
        aria-live="polite"
        aria-busy={props.status === "pending"}
        className="flex-1 px-5 pt-4 pb-3"
      >
        <ResultBody {...props} />
      </div>
      {props.status === "success" && props.translation && (
        <ResultFooter {...props} translation={props.translation} />
      )}
    </section>
  );
}

function ResultBody({
  status,
  translation,
  language,
  errorMessage,
  isSlow,
  onRetry,
}: ResultPanelProps) {
  if (status === "pending") {
    return (
      <div className="flex flex-col gap-4 pt-1.5">
        <span className="sr-only">Translating…</span>
        <SkeletonLines lines={3} />
        {isSlow && <p className="text-sm text-ink-muted">Taking longer than usual…</p>}
      </div>
    );
  }
  if (status === "error") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 pt-1">
        <p className="flex items-start gap-2 text-ink">
          <AlertIcon className="mt-0.5 text-danger" />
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
      <p lang={language} className="text-display break-words whitespace-pre-wrap text-ink">
        {translation.translated_text}
      </p>
    );
  }
  return <p className="text-display text-ink-subtle">Your translation will appear here.</p>;
}

function ResultFooter(props: ResultPanelProps & { translation: Translation }) {
  const { translation, detectedLanguageName, listen } = props;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5">
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-2 text-xs text-ink-subtle">
        {detectedLanguageName && (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-text">
            Detected: {detectedLanguageName}
          </span>
        )}
        <span>
          {providerShortName(translation.provider)} ·{" "}
          {props.fromHistory ? (
            "from history"
          ) : (
            <span className="font-mono">{translation.latency_ms} ms</span>
          )}
        </span>
      </p>
      <div className="ml-auto flex items-center gap-1">
        <IconButton
          label={
            listen.available
              ? listen.speaking
                ? "Stop listening"
                : "Listen"
              : listen.unavailableReason
          }
          onClick={listen.onToggle}
          disabled={!listen.available}
          aria-pressed={listen.speaking}
        >
          {listen.speaking ? <StopIcon /> : <SpeakerIcon />}
        </IconButton>
        <IconButton label="Copy translation" onClick={props.onCopy}>
          <CopyIcon />
        </IconButton>
      </div>
    </div>
  );
}
