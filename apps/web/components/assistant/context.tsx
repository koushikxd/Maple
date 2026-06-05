"use client";

import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

type AssistantContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Latest prefill request; the panel reads + clears it when it mounts a draft. */
  prefill: string | null;
  clearPrefill: () => void;
  /** Open the panel, optionally seeding the input with a question. */
  openAssistant: (prefill?: string) => void;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

/** Holds the global assistant slide-over's open state + an optional prefill. */
export const AssistantProvider = ({ children }: PropsWithChildren) => {
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState<string | null>(null);

  const openAssistant = useCallback((next?: string) => {
    if (next !== undefined) {
      setPrefill(next);
    }
    setOpen(true);
  }, []);

  const clearPrefill = useCallback(() => setPrefill(null), []);

  const value = useMemo(
    () => ({ open, setOpen, prefill, clearPrefill, openAssistant }),
    [open, prefill, clearPrefill, openAssistant]
  );

  return (
    <AssistantContext.Provider value={value}>
      {children}
    </AssistantContext.Provider>
  );
};

export const useAssistant = (): AssistantContextValue => {
  const ctx = useContext(AssistantContext);
  if (!ctx) {
    throw new Error("useAssistant must be used within an AssistantProvider");
  }
  return ctx;
};
