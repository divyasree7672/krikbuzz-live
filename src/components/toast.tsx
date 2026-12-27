"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, Zap } from "lucide-react";

export type ToastTone = "success" | "error" | "info" | "wicket";
export type Toast = { id: number; title: string; description?: string; tone: ToastTone };

type ToastValue = { push: (toast: Omit<Toast, "id">) => void; dismiss: (id: number) => void };

const ToastContext = createContext<ToastValue | null>(null);
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = nextId++;
      setToasts((current) => [...current.slice(-3), { ...toast, id }]);
      setTimeout(() => dismiss(id), toast.tone === "wicket" ? 7000 : 4800);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-3 top-3 z-[70] flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:top-5 sm:w-96"
        role="region"
        aria-live="polite"
        aria-label="Notifications"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3 shadow-2xl backdrop-blur-md animate-[slide-up_0.3s_ease] ${
              toast.tone === "error"
                ? "border-red-500/40 bg-red-950/85"
                : toast.tone === "wicket"
                  ? "border-amber-400/50 bg-amber-950/85"
                  : toast.tone === "success"
                    ? "border-pitch-500/40 bg-navy-850/95"
                    : "border-slate-500/30 bg-navy-850/95"
            }`}
          >
            <span className="mt-0.5 shrink-0">
              {toast.tone === "error" ? (
                <AlertTriangle className="h-5 w-5 text-red-400" aria-hidden />
              ) : toast.tone === "wicket" ? (
                <Zap className="h-5 w-5 text-amber-300" aria-hidden />
              ) : toast.tone === "success" ? (
                <CheckCircle2 className="h-5 w-5 text-pitch-400" aria-hidden />
              ) : (
                <Info className="h-5 w-5 text-sky-300" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-50">{toast.title}</p>
              {toast.description ? <p className="mt-0.5 text-xs text-slate-300/90">{toast.description}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
