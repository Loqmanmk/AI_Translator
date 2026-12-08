import { useState } from "react";

import { useLanguages, useProviders, useTranslateMutation } from "@/api/queries";
import {
  MAX_TEXT_LENGTH,
  translateRequestSchema,
  type HistoryItem,
  type TranslateRequest,
  type Translation,
} from "@/api/schemas";
import {
  AUTO_DETECT,
  useLanguagePreferences,
} from "@/features/translate/hooks/useLanguagePreferences";
import { useProviderPreference } from "@/features/translate/hooks/useProviderPreference";
import { AUTOMATIC_PROVIDER } from "@/features/translate/providers";
import { countCharacters } from "@/lib/text";
import { useOnlineStatus } from "@/lib/useOnlineStatus";

type ResultStatus = "idle" | "pending" | "success" | "error";

/** What the result panel shows: a fresh translation, or one restored from history. */
interface ShownResult {
  status: ResultStatus;
  translation: Translation | undefined;
  /** Language of the shown text (the target at request time, not the current pick). */
  language: string | undefined;
  detectedSource: string | null;
  fromHistory: boolean;
}

function showRestored(item: HistoryItem): ShownResult {
  return {
    status: "success",
    translation: {
      translated_text: item.translated_text,
      detected_source_lang: item.detected_source_lang,
      provider: item.provider,
      latency_ms: 0,
    },
    language: item.target_lang,
    detectedSource: item.source_lang === null ? item.detected_source_lang : null,
    fromHistory: true,
  };
}

function showRequest(
  status: ResultStatus,
  translation: Translation | undefined,
  request: TranslateRequest | undefined,
): ShownResult {
  return {
    status,
    translation,
    language: request?.target_lang,
    detectedSource:
      request?.source_lang === null ? (translation?.detected_source_lang ?? null) : null,
    fromHistory: false,
  };
}

/**
 * Everything the translate screen needs: form state, validation, the request, restoring
 * from history and the swap rules. Components stay presentational.
 */
export function useTranslator() {
  const languages = useLanguages();
  const preferences = useLanguagePreferences(languages.data);
  const providers = useProviders();
  const engine = useProviderPreference(providers.data);
  const mutation = useTranslateMutation();
  const isOnline = useOnlineStatus();
  const [text, setText] = useState("");
  const [restored, setRestored] = useState<HistoryItem | null>(null);

  const characterCount = countCharacters(text);
  const isOverLimit = characterCount > MAX_TEXT_LENGTH;
  const canTranslate = text.trim().length > 0 && !isOverLimit && !mutation.isPending && isOnline;
  const shown =
    restored && mutation.isIdle
      ? showRestored(restored)
      : showRequest(mutation.status, mutation.data, mutation.variables);

  const translate = () => {
    const request = translateRequestSchema.safeParse({
      text,
      source_lang: preferences.source === AUTO_DETECT ? null : preferences.source,
      target_lang: preferences.target,
      provider: engine.provider === AUTOMATIC_PROVIDER ? null : engine.provider,
    });
    if (canTranslate && request.success) {
      setRestored(null);
      mutation.mutate(request.data);
    }
  };

  const retry = () => {
    if (mutation.variables) mutation.mutate(mutation.variables);
  };

  /** Bring a past translation back on screen, without a new request. */
  const restore = (item: HistoryItem) => {
    mutation.reset();
    setText(item.text);
    preferences.setBoth({ source: item.source_lang ?? AUTO_DETECT, target: item.target_lang });
    setRestored(item);
  };

  const swapSource = preferences.source === AUTO_DETECT ? shown.detectedSource : preferences.source;
  const canSwap = swapSource !== null && swapSource !== preferences.target;

  const swap = () => {
    if (!canSwap) return;
    preferences.setBoth({ source: preferences.target, target: swapSource });
    if (shown.translation) setText(shown.translation.translated_text);
    setRestored(null);
    mutation.reset();
  };

  const clear = () => {
    setText("");
    setRestored(null);
    mutation.reset();
  };

  return {
    languages,
    providers,
    provider: engine.provider,
    setProvider: engine.setProvider,
    source: preferences.source,
    target: preferences.target,
    setSource: preferences.setSource,
    setTarget: preferences.setTarget,
    text,
    setText,
    characterCount,
    isOverLimit,
    canTranslate,
    isOnline,
    translate,
    retry,
    restore,
    swap,
    canSwap,
    clear,
    status: shown.status,
    result: shown.translation,
    isFromHistory: shown.fromHistory,
    error: mutation.error,
    resultLanguage: shown.language ?? preferences.target,
    detectedSource: shown.detectedSource,
  };
}

/** Everything useTranslator returns (passed to the Translate screen). */
export type Translator = ReturnType<typeof useTranslator>;
