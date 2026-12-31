import { useContext, useId, useLayoutEffect, useReducer, useSyncExternalStore } from "react";
import { type Attribution, PLACED_CSS } from "../attribution.ts";
import { AttributionContext } from "../attribution-context.ts";
import { en } from "../strings/en.ts";

export type PoweredByProps = { className?: string };

const CSS =
  '[data-nomli-part="powered-by"]:where(:not([class])){display:block;width:fit-content;margin:1rem auto;padding:.25rem .625rem;border-radius:.25rem;background:#fff;color:#1a1a1a;font-size:.8125rem;line-height:1.5;text-decoration:none}';

const Styles = () => (
  <style href="nomli-powered-by" precedence="nomli">
    {CSS}
  </style>
);

const never = () => () => {};

/** The "Powered by Nomli" line. Placed in a site, it replaces the one NomliProvider adds. */
export function PoweredBy({ className }: PoweredByProps) {
  const attribution = useContext(AttributionContext);
  if (!attribution) throw new Error(en.missingProvider);
  useSyncExternalStore(never, () => true, attribution.markRendered);
  useLayoutEffect(() => attribution.mount(), [attribution]);
  return (
    <>
      <Styles />
      <style href="nomli-powered-by-placed" precedence="nomli">
        {PLACED_CSS}
      </style>
      <a
        href="https://nomli.co"
        className={className}
        data-nomli-part="powered-by"
        data-nomli-placed=""
      >
        {en.poweredBy}
      </a>
    </>
  );
}

/** Rendered by the provider after the site, so the site's own line is known first. */
export function DefaultPoweredBy({ attribution }: { attribution: Attribution }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const { subscribe, settle, watchHydration, placed, placedOnServer, final } = attribution;
  const id = useId();
  const hidden = useSyncExternalStore(subscribe, placed, () => placedOnServer(id));
  // useSyncExternalStore subscribes after paint; this settles the line before it.
  useLayoutEffect(() => {
    const stop = subscribe(refresh);
    settle();
    refresh();
    const unwatch = watchHydration();
    return () => {
      stop();
      unwatch();
    };
  }, [subscribe, settle, watchHydration]);
  if (hidden) return null;
  return (
    <>
      <Styles />
      <a
        href="https://nomli.co"
        data-nomli-part="powered-by"
        data-nomli-default={final() ? "shown" : id}
      >
        {en.poweredBy}
      </a>
    </>
  );
}
