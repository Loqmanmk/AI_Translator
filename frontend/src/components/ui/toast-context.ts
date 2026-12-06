import { createContext, use } from "react";

export type ToastTone = "success" | "error";

export interface ToastApi {
  show: (message: string, tone?: ToastTone) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

/** Show short, non-blocking feedback ("Copied!"). Must be used inside `ToastProvider`. */
export function useToast(): ToastApi {
  const toast = use(ToastContext);
  if (!toast) {
    throw new Error("useToast must be used inside <ToastProvider>.");
  }
  return toast;
}
