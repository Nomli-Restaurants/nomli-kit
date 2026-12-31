import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";

export type DialogProps = {
  part: string;
  labelledBy: string;
  onClose: (() => void) | undefined;
  className?: string | undefined;
  busy?: boolean;
  children: ReactNode;
};

const CHOICE = ':where([data-nomli-part="modifier-choice"])';
const DRAWER = ':where([data-nomli-part="cart-drawer"])';

// One element per selector: this beats a reset, and any class outside a cascade layer beats this.
const CSS = [
  `dialog${CHOICE}{box-sizing:border-box;width:min(28rem,calc(100% - 2rem));margin:auto;padding:1.5rem;border:0;border-radius:.75rem}`,
  `${CHOICE} fieldset{margin:0 0 1rem;padding:0;border:0}`,
  `${CHOICE} label{display:block;padding:.5rem 0}`,
  `dialog${DRAWER}{box-sizing:border-box;inset:0 0 0 auto;width:min(26rem,100%);height:auto;max-width:none;max-height:none;margin:0;padding:1.5rem;border:0;overflow:auto}`,
].join("");

const outside = (e: MouseEvent<HTMLElement>) => {
  const box = e.currentTarget.getBoundingClientRect();
  return (
    e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom
  );
};

/** A native modal: the browser makes the page behind it inert and keeps focus in reach. */
export function Dialog({ part, labelledBy, onClose, className, busy, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const leaving = useRef(false);

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    leaving.current = false;
    if (dialog && !dialog.open) dialog.showModal();
    dialog?.focus();
    return () => {
      // An open modal keeps its trigger inert, and an inert element cannot take focus.
      leaving.current = true;
      dialog?.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  // Focus falls to the body when the focused control goes away, a removed line for one.
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
  });

  return (
    <>
      <style href="nomli-dialog" precedence="nomli">
        {CSS}
      </style>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape is the keyboard way, through cancel */}
      <dialog
        ref={ref}
        tabIndex={-1}
        className={className}
        data-nomli-part={part}
        aria-labelledby={labelledBy}
        aria-busy={busy}
        onCancel={(e) => {
          e.preventDefault();
          onClose?.();
        }}
        onClose={(e) => {
          const dialog = e.currentTarget;
          if (!leaving.current && !dialog.open) dialog.showModal();
        }}
        onMouseDown={(e) => {
          pressedOutside.current = e.target === e.currentTarget && outside(e);
        }}
        onClick={(e) => {
          if (pressedOutside.current && e.target === e.currentTarget && outside(e)) onClose?.();
        }}
      >
        {children}
      </dialog>
    </>
  );
}
