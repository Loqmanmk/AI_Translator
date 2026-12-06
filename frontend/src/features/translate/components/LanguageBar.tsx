import type { Language } from "@/api/schemas";
import { Button } from "@/components/ui/Button";
import { AlertIcon, RetryIcon, SwapIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { SkeletonBlock } from "@/components/ui/Skeleton";
import { AUTO_DETECT } from "@/features/translate/hooks/useLanguagePreferences";

interface LanguageBarProps {
  languages: readonly Language[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  source: string;
  target: string;
  onSourceChange: (code: string) => void;
  onTargetChange: (code: string) => void;
  onSwap: () => void;
  canSwap: boolean;
}

export function LanguageBar(props: LanguageBarProps) {
  if (props.isError) {
    return <LanguagesError onRetry={props.onRetry} />;
  }
  if (props.isLoading || !props.languages) {
    return <LanguagesLoading />;
  }
  const { languages } = props;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:gap-3">
      <Select
        label="From"
        value={props.source}
        onChange={(event) => {
          props.onSourceChange(event.target.value);
        }}
      >
        <option value={AUTO_DETECT}>Auto-detect</option>
        {languages.map((language) => (
          <option key={language.code} value={language.code}>
            {language.name}
          </option>
        ))}
      </Select>
      <IconButton
        label={props.canSwap ? "Swap languages" : "Swap languages (pick or detect a source first)"}
        onClick={props.onSwap}
        disabled={!props.canSwap}
        className="mb-0.5 border border-border bg-surface"
      >
        <SwapIcon className="size-4" />
      </IconButton>
      <Select
        label="To"
        value={props.target}
        onChange={(event) => {
          props.onTargetChange(event.target.value);
        }}
      >
        {languages.map((language) => (
          <option key={language.code} value={language.code}>
            {language.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

function LanguagesLoading() {
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:gap-3"
      aria-busy="true"
    >
      <span className="sr-only">Loading languages…</span>
      <SkeletonBlock className="h-11" />
      <SkeletonBlock className="size-10" />
      <SkeletonBlock className="h-11" />
    </div>
  );
}

function LanguagesError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-danger-soft px-4 py-3"
    >
      <p className="flex items-center gap-2 text-sm text-ink">
        <AlertIcon className="size-5 text-danger" />
        We couldn't load the list of languages.
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        <RetryIcon className="size-4" />
        Try again
      </Button>
    </div>
  );
}
