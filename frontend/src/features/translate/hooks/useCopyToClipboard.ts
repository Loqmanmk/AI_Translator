import { useCallback } from "react";

import { useToast } from "@/components/ui/toast-context";

export const COPIED_MESSAGE = "Copied!";
export const COPY_FAILED_MESSAGE = "Couldn't copy. Select the text and copy it manually.";

/** Copy text and confirm with a toast (the clipboard API can be blocked, so failures are handled). */
export function useCopyToClipboard() {
  const toast = useToast();

  return useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        toast.show(COPIED_MESSAGE, "success");
      } catch {
        toast.show(COPY_FAILED_MESSAGE, "error");
      }
    },
    [toast],
  );
}
