import { type KeyboardEvent, useEffect, useRef } from "react";

export function useDialog(onClose: (() => void) | undefined) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => {
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  return {
    ref,
    tabIndex: -1,
    "aria-modal": true as const,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    },
  };
}
