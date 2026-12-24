/**
 * The `linkIris` "Open" link. Only http: and https: URLs, parsed with URL,
 * become links: never javascript:, data: or anything else. The viewer itself
 * never fetches the IRI; the reader's own click opens it in a new tab.
 */
import type { Messages } from "../locale";
import type { NodeKind } from "../rdf/graphModel";

const WEB_SCHEMES = new Set(["http:", "https:"]);

/** The IRI as a normalized http(s) URL, or undefined for any other scheme or a string that is not a URL. */
export function webUrl(iri: string): string | undefined {
  // URL trims surrounding whitespace; an IRI with any is not a web page link.
  if (iri !== iri.trim()) return undefined;
  try {
    const url = new URL(iri);
    return WEB_SCHEMES.has(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export interface LinkTarget {
  id: string;
  label: string;
  kind: NodeKind;
  /** Blank nodes have no IRI to open, whatever their id looks like. */
  isBlankNode?: boolean;
}

/** An "Open" link for the element, or undefined for a literal, a blank node or an IRI that is not a web URL. */
export function iriLink(doc: Document, node: LinkTarget, messages: Messages): HTMLAnchorElement | undefined {
  if (node.kind === "literal" || node.isBlankNode) return undefined;
  const href = webUrl(node.id);
  if (!href) return undefined;
  const link = doc.createElement("a");
  link.className = "ov-iri-link";
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = messages.openIri;
  link.setAttribute("aria-label", messages.openIriLabel.replace("{0}", () => node.label));
  link.title = href;
  return link;
}
