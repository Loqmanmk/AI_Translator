import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";

import { AlertIcon, CheckIcon } from "@/components/ui/Icon";
import { ToastContext, type ToastApi, type ToastTone } from "@/components/ui/toast-context";

const TOAST_DURATION_MS = 2500;
const MAX_VISIBLE_TOASTS = 3;

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

/** Provides `useToast()` and renders toasts in a polite live region (read by screen readers). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (message: string, tone: ToastTone = "success") => {
      nextId.current += 1;
      const id = nextId.current;
      setToasts((current) => [...current.slice(1 - MAX_VISIBLE_TOASTS), { id, message, tone }]);
      window.setTimeout(() => {
        dismiss(id);
      }, TOAST_DURATION_MS);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(() => ({ show }), [show]);

  return (
    <ToastContext value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="flex animate-toast-in items-center gap-2 rounded-full bg-board py-2.5 pr-4 pl-3 font-instrument text-sm font-semibold tracking-wide text-tile-ink shadow-toast"
          >
            {toast.tone === "success" ? (
              <CheckIcon className="size-4" />
            ) : (
              <AlertIcon className="size-4" />
            )}
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
