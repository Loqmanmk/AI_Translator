import { MicIcon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

export const NO_VOICE_INPUT = "Voice input isn't available in this browser";

interface MicButtonProps {
  /** Accessible name (and visible text for the large button) when idle, e.g. "Speak French". */
  label: string;
  /** Name while listening, e.g. "Stop dictation". Defaults to the idle label. */
  listeningLabel?: string;
  listening: boolean;
  supported: boolean;
  disabled?: boolean;
  onClick: () => void;
  size?: "sm" | "lg";
}

/**
 * The microphone toggle. It only listens after a tap, shows that it is listening (a lit
 * signal and "Listening…"), and explains itself when the browser has no voice input.
 */
export function MicButton({
  label,
  listeningLabel = label,
  listening,
  supported,
  disabled = false,
  onClick,
  size = "sm",
}: MicButtonProps) {
  const name = !supported ? NO_VOICE_INPUT : listening ? listeningLabel : label;
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        aria-label={name}
        title={name}
        aria-pressed={listening}
        disabled={!supported || disabled}
        onClick={onClick}
        data-listening={listening}
        className={cn(
          "mic-button inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-instrument font-semibold",
          "transition-[color,background-color,box-shadow,transform] active:translate-y-px",
          "disabled:pointer-events-none disabled:opacity-40",
          size === "sm"
            ? "size-10 text-ink-muted hover:bg-surface-muted hover:text-ink"
            : "h-14 px-6 text-base",
        )}
      >
        <MicIcon className={size === "sm" ? "size-4" : "size-5"} />
        {size === "lg" && <span>{label}</span>}
      </button>
      <span role="status" className="text-xs text-ink-muted">
        {listening ? "Listening…" : ""}
      </span>
    </span>
  );
}
