import { useEffect, useEffectEvent } from "react";

/** Ctrl+Enter (⌘+Enter on Mac) anywhere on the page runs `onSubmit`. */
export function useSubmitShortcut(onSubmit: () => void) {
  const handleSubmit = useEffectEvent(onSubmit);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isShortcut = event.key === "Enter" && (event.ctrlKey || event.metaKey);
      if (isShortcut && !event.isComposing) {
        event.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}

/** The modifier key name to show in hints. */
export function shortcutModifierLabel(): string {
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";
}
