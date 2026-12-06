import { useState } from "react";

import { useLanguages, useProviders, useTranslateMutation } from "@/api/queries";
import { MAX_TEXT_LENGTH, translateRequestSchema } from "@/api/schemas";
import {
  AUTO_DETECT,
  useLanguagePreferences,
} from "@/features/translate/hooks/useLanguagePreferences";
import { useProviderPreference } from "@/features/translate/hooks/useProviderPreference";
import { AUTOMATIC_PROVIDER } from "@/features/translate/providers";
import { countCharacters } from "@/lib/text";
import { useOnlineStatus } from "@/lib/useOnlineStatus";

/**
 * Everything the translate screen needs: form state, validation, the request and the
 * swap rules. Components stay presentational and only call what this hook returns.
 */
export function useTranslator() {
  const languages = useLanguages();
  const preferences = useLanguagePreferences(languages.data);
  const providers = useProviders();
  const engine = useProviderPreference(providers.data);
  const mutation = useTranslateMutation();
  const isOnline = useOnlineStatus();
  const [text, setText] = useState("");

  const characterCount = countCharacters(text);
  const isOverLimit = characterCount > MAX_TEXT_LENGTH;
  const canTranslate = text.trim().length > 0 && !isOverLimit && !mutation.isPending && isOnline;

  const translate = () => {
    const request = translateRequestSchema.safeParse({
      text,
      source_lang: preferences.source === AUTO_DETECT ? null : preferences.source,
      target_lang: preferences.target,
      provider: engine.provider === AUTOMATIC_PROVIDER ? null : engine.provider,
    });
    if (canTranslate && request.success) {
      mutation.mutate(request.data);
    }
  };

  const retry = () => {
    if (mutation.variables) {
      mutation.mutate(mutation.variables);
    }
  };

  const detectedSource =
    mutation.variables?.source_lang === null ? (mutation.data?.detected_source_lang ?? null) : null;
  const swapSource = preferences.source === AUTO_DETECT ? detectedSource : preferences.source;
  const canSwap = swapSource !== null && swapSource !== preferences.target;

  const swap = () => {
    if (!canSwap) return;
    preferences.setBoth({ source: preferences.target, target: swapSource });
    if (mutation.data) setText(mutation.data.translated_text);
    mutation.reset();
  };

  const clear = () => {
    setText("");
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
    swap,
    canSwap,
    clear,
    status: mutation.status,
    result: mutation.data,
    error: mutation.error,
    /** Language of the shown result (the target at request time, not the current pick). */
    resultLanguage: mutation.variables?.target_lang ?? preferences.target,
    detectedSource,
  };
}
