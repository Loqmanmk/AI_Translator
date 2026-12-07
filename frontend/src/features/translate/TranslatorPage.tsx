import { OfflineBanner } from "@/components/OfflineBanner";
import { HistoryPanel } from "@/features/history/components/HistoryPanel";
import { LanguageBar } from "@/features/translate/components/LanguageBar";
import { ProviderSelect } from "@/features/translate/components/ProviderSelect";
import { ResultPanel } from "@/features/translate/components/ResultPanel";
import { SourcePanel } from "@/features/translate/components/SourcePanel";
import { useCopyToClipboard } from "@/features/translate/hooks/useCopyToClipboard";
import { useSubmitShortcut } from "@/features/translate/hooks/useSubmitShortcut";
import { useTextToSpeech } from "@/features/translate/hooks/useTextToSpeech";
import { useTranslator } from "@/features/translate/hooks/useTranslator";
import { useDelayedFlag } from "@/lib/useDelayedFlag";

/** After this long, the loading state says the request is slow. */
const SLOW_REQUEST_MS = 5000;

export function TranslatorPage() {
  const translator = useTranslator();
  const speech = useTextToSpeech();
  const copy = useCopyToClipboard();
  const isSlow = useDelayedFlag(translator.status === "pending", SLOW_REQUEST_MS);
  useSubmitShortcut(translator.translate);

  const languageName = (code: string | null) =>
    translator.languages.data?.find((language) => language.code === code)?.name ?? code;
  const resultText = translator.result?.translated_text ?? "";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Translate</h1>
          <p className="text-ink-muted">
            Type or paste text, choose a language, and press Translate.
          </p>
        </div>
        <div className="sm:w-64">
          <ProviderSelect
            providers={translator.providers.data}
            value={translator.provider}
            onChange={translator.setProvider}
          />
        </div>
      </div>
      {!translator.isOnline && <OfflineBanner />}
      <LanguageBar
        languages={translator.languages.data}
        isLoading={translator.languages.isPending}
        isError={translator.languages.isError}
        onRetry={() => void translator.languages.refetch()}
        source={translator.source}
        target={translator.target}
        onSourceChange={translator.setSource}
        onTargetChange={translator.setTarget}
        onSwap={translator.swap}
        canSwap={translator.canSwap}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <SourcePanel
          text={translator.text}
          onTextChange={translator.setText}
          characterCount={translator.characterCount}
          isOverLimit={translator.isOverLimit}
          onClear={translator.clear}
          onTranslate={translator.translate}
          canTranslate={translator.canTranslate}
          isTranslating={translator.status === "pending"}
        />
        <ResultPanel
          status={translator.status}
          translation={translator.result}
          language={translator.resultLanguage}
          detectedLanguageName={
            translator.detectedSource && languageName(translator.detectedSource)
          }
          fromHistory={translator.isFromHistory}
          errorMessage={translator.error?.message ?? null}
          isSlow={isSlow}
          onRetry={translator.retry}
          onCopy={() => void copy(resultText)}
          listen={{
            available: speech.canSpeak(translator.resultLanguage),
            speaking: speech.speaking,
            unavailableReason: speech.supported
              ? "Listening isn't available for this language on your device"
              : "Listening isn't supported in this browser",
            onToggle: () => {
              if (speech.speaking) speech.stop();
              else speech.speak(resultText, translator.resultLanguage);
            },
          }}
        />
      </div>
      <HistoryPanel
        onRestore={(item) => {
          translator.restore(item);
          scrollToTop();
        }}
      />
    </div>
  );
}

/** Bring the restored translation into view (instantly if the user prefers less motion). */
function scrollToTop(): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
}
