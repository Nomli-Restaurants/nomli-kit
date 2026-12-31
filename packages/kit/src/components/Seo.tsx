import { useEffect } from "react";

export type SeoProps = {
  title?: string;
  description?: string;
  canonical?: string;
};

const MARK = "data-nomli-seo";

// Hydrating, React takes over a tag that is already in the head, and that tag can be ours.
const claim = (node: Element | null) => node?.removeAttribute(MARK);
// The refs miss a tag the page prints by itself. React fails on unmount when its node is gone.
const isReacts = (node: Element) => Object.keys(node).some((key) => key.startsWith("__react"));

/** Prints what it is given. Nomli adds the tags a page leaves out when it serves the page. */
export function Seo({ title, description, canonical }: SeoProps) {
  useEffect(() => {
    const ours = [
      ...(title ? [`title[${MARK}]`] : []),
      ...(description ? [`meta[name="description"][${MARK}]`] : []),
    ];
    for (const selector of ours) {
      const node = document.head.querySelector(selector);
      if (node && !isReacts(node)) node.remove();
    }
  }, [title, description]);
  return (
    <>
      {title ? <title ref={claim}>{title}</title> : null}
      {description ? <meta ref={claim} name="description" content={description} /> : null}
      {canonical ? <link rel="canonical" href={canonical} /> : null}
    </>
  );
}
