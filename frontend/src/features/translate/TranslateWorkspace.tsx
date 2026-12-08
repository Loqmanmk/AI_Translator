import { HistoryPanel } from "@/features/history/components/HistoryPanel";
import { LanguageBar } from "@/features/translate/components/LanguageBar";
import { ResultPanel } from "@/features/translate/components/ResultPanel";
import { SourcePanel } from "@/features/translate/components/SourcePanel";
import { useCopyToClipboard } from "@/features/translate/hooks/useCopyToClipboard";
import { useStopSpeechOnChange } from "@/features/translate/hooks/useStopSpeechOnChange";
import { useSubmitShortcut } from "@/features/translate/hooks/useSubmitShortcut";
import { useTextToSpeech } from "@/features/translate/hooks/useTextToSpeech";
import type { Translator } from "@/features/translate/hooks/useTranslator";
import { useDictation } from "@/features/voice/useDictation";
import { RouteTiles } from "@/features/translate/board/RouteTiles";
import { AUTO_DETECT } from "@/features/translate/hooks/useLanguagePreferences";
import { useDelayedFlag } from "@/lib/useDelayedFlag";
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

/** After this long, the loading state says the request is slow. */
const SLOW_REQUEST_MS = 5000;

/**
 * The Translate screen: languages, input with dictation, the flip board and history.
 * Unmounting it (switching to Conversation) stops its dictation and speech.
 */
export function TranslateWorkspace({ translator }: { translator: Translator }) {
  const speech = useTextToSpeech();
  const copy = useCopyToClipboard();
  const isSlow = useDelayedFlag(translator.status === "pending", SLOW_REQUEST_MS);
  const reducedMotion = usePrefersReducedMotion();
  const dictation = useDictation({
    text: translator.text,
    setText: translator.setText,
    language: translator.source === AUTO_DETECT ? navigator.language : translator.source,
  });
  const translate = () => {
    dictation.cancel();
    translator.translate();
  };
  useSubmitShortcut(translate);

  const languageName = (code: string | null) =>
    translator.languages.data?.find((language) => language.code === code)?.name ?? code;
  const resultText = translator.result?.translated_text ?? "";
  const routeFrom =
    translator.source === AUTO_DETECT ? translator.detectedSource : translator.source;
  useStopSpeechOnChange(
    speech.stop,
    `${translator.status}|${translator.resultLanguage}|${resultText}`,
  );

  return (
    <>
      <div className="instrument flex flex-col gap-4 rounded-panel p-4 sm:gap-5 sm:p-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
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
          </div>
          <RouteTiles from={routeFrom} to={translator.target} />
        </div>
        <SourcePanel
          text={translator.text}
          onTextChange={translator.setText}
          characterCount={translator.characterCount}
          isOverLimit={translator.isOverLimit}
          onClear={translator.clear}
          onTranslate={translate}
          dictation={{ ...dictation, disabled: speech.speaking }}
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
          animate={!translator.isFromHistory && !reducedMotion}
          spokenWord={speech.spokenWord}
          errorMessage={translator.error?.message ?? null}
          isSlow={isSlow}
          onRetry={translator.retry}
          onCopy={() => void copy(resultText)}
          listen={{
            available: speech.canSpeak(translator.resultLanguage),
            // Never read aloud into an open mic.
            paused: dictation.listening,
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
    </>
  );
}

/** Bring the restored translation into view (instantly if the user prefers less motion). */
function scrollToTop(): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
}
