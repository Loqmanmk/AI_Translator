import { useEffect, useState } from "react";

import type { Provider } from "@/api/schemas";
import { AUTOMATIC_PROVIDER } from "@/features/translate/providers";
import { readStorage, writeStorage } from "@/lib/storage";

const STORAGE_KEY = "translator.provider";

/**
 * The engine the user prefers, remembered between visits. A remembered engine that
 * this server no longer offers falls back to automatic selection.
 */
export function useProviderPreference(providers: readonly Provider[] | undefined) {
  const [preferred, setPreferred] = useState(() => readStorage(STORAGE_KEY) ?? AUTOMATIC_PROVIDER);

  useEffect(() => {
    writeStorage(STORAGE_KEY, preferred);
  }, [preferred]);

  const isOffered =
    preferred === AUTOMATIC_PROVIDER ||
    providers === undefined ||
    providers.some((provider) => provider.name === preferred);

  return {
    provider: isOffered ? preferred : AUTOMATIC_PROVIDER,
    setProvider: setPreferred,
  };
}
