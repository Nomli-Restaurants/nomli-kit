/** How long a prerendered line that has not hydrated yet still counts as the site's own. */
export const HYDRATION_WAIT_MS = 10_000;

const LINE = 'a[data-nomli-part="powered-by"][href="https://nomli.co"]';
const PLACED = `${LINE}[data-nomli-placed]`;

/** Hides a default the server printed before it reached the placed line. */
export const PLACED_CSS = `:root:has(${PLACED}) ${LINE}[data-nomli-default]:not([data-nomli-default="shown"]){display:none}`;

/** Tells a provider whether its site placed the line itself. */
export function createAttribution() {
  const listeners = new Set<() => void>();
  let count = 0;
  let rendered = false;
  let settled = false;
  /** True from hydration until a placed line mounts or the wait is over. */
  let hydrating = false;
  let printed = false;
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const unhydrated = () => hydrating && printed && document.querySelector(PLACED) !== null;
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    mount: () => {
      hydrating = false;
      count += 1;
      notify();
      return () => {
        count -= 1;
        notify();
      };
    },
    /** Called while rendering on the server, where effects never run. */
    markRendered: () => {
      rendered = true;
      return true;
    },
    /** Until the first effects have run, a site's own line may still be on its way. */
    settle: () => {
      settled = true;
    },
    placed: () => !settled || count > 0 || unhydrated(),
    /** From here on PLACED_CSS no longer applies, so nothing in the page can hide the default. */
    final: () => settled && !hydrating,
    /** A page left before its line hydrates runs no effect, so its removal is watched for. */
    watchHydration: () => {
      if (!hydrating) return () => {};
      const timer = setTimeout(() => {
        hydrating = false;
        notify();
      }, HYDRATION_WAIT_MS);
      const observer = new MutationObserver(() => {
        if (unhydrated()) return;
        observer.disconnect();
        notify();
      });
      if (unhydrated()) observer.observe(document, { childList: true, subtree: true });
      return () => {
        clearTimeout(timer);
        observer.disconnect();
      };
    },
    /** Hydration has to repeat what the server printed: `id` finds this provider's own default. */
    placedOnServer: (id: string) => {
      if (typeof document === "undefined") return rendered;
      if (!settled) hydrating = true;
      if (document.querySelector(`${LINE}[data-nomli-default="${id}"]`)) return false;
      printed = rendered || document.querySelector(PLACED) !== null;
      return printed;
    },
  };
}

export type Attribution = ReturnType<typeof createAttribution>;
