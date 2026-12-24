import type { Locale } from "./locale";
import type { Theme } from "./theme";

export type ViewMode = "schema" | "triples";
/**
 * How the triples view draws: `explore` starts from one root and grows by
 * expanding nodes; `all` draws every parsed triple at once.
 */
export type TriplesMode = "explore" | "all";
export type LayoutName = "fcose" | "dagre";
export type ViewerStatus = "loading" | "ready" | "error" | "empty" | "destroyed";

export interface OntologyViewerError {
  message: string;
  line?: number;
  column?: number;
  cause?: unknown;
}

export interface OntologyViewerOptions {
  /** Initial CSS height. Safe numeric CSS lengths only. Default: 600px. */
  height?: string;
  /** Theme; auto follows prefers-color-scheme. */
  theme?: Theme;
  /** Locale; auto follows navigator.language. */
  locale?: Locale;
  /** Automatic graph layout. */
  layout?: LayoutName;
  /** Initial graph view. */
  defaultView?: ViewMode;
  /**
   * How the triples view draws: `explore` (default) starts from one root and
   * grows as nodes are expanded; `all` draws every parsed triple.
   */
  triplesMode?: TriplesMode;
  /**
   * @deprecated Since 0.3.0. Use `triplesMode`. `false` maps to
   * `triplesMode: "all"`; `true` has no effect.
   */
  compactTriples?: boolean;
  /** Base IRI used when the Turtle source has no @base directive. */
  baseIri?: string;
  /** @deprecated Use baseIri. */
  baseIRI?: string;
  /**
   * IRI of the element the Explore mode starts from, instead of the start
   * list. It does not change `defaultView` or `triplesMode`: switching to the
   * Explore mode later starts there. Ignored when the document lacks it.
   */
  startIri?: string;
  /**
   * Show an "Open" link in the triples view's Inspector for elements whose
   * IRI is an http(s) URL. Off by default: many IRIs name no web page.
   */
  linkIris?: boolean;
  /** Opt-in localStorage namespace. Omit to disable persistence. */
  storageKey?: string;
  /** Inject the bundled stylesheet. Set false when loading style.css under strict CSP. */
  injectStyles?: boolean;
  /** Called after a valid graph has rendered. */
  onReady?: (instance: OntologyViewerInstance) => void;
  /** Called for parse or rendering failures. */
  onError?: (error: OntologyViewerError, instance: OntologyViewerInstance) => void;
  /** Called whenever the selected graph element changes. */
  onSelectionChange?: (id: string | undefined) => void;
}

export interface InitializeOptions extends OntologyViewerOptions {
  /** Scan matching source elements once the page load is stable. */
  startOnLoad?: boolean;
  /** Selector used by the scanner. Default: pre.ontologyviewer plus inert text/turtle script sources. */
  selector?: string;
}

export interface OntologyViewerInstance {
  readonly container: HTMLElement;
  readonly sourceElement: HTMLElement;
  readonly status: ViewerStatus;
  readonly error: OntologyViewerError | undefined;
  update(turtle: string): Promise<void>;
  destroy(): void;
  fit(): void;
  runLayout(name?: LayoutName): void;
  exportPng(): Promise<Blob>;
  /**
   * Switches to the triples view's Explore mode and draws `iri` as the
   * starting element; within the Explore mode, Back returns to the previous
   * starting element (it does not switch the view or mode back). Returns false,
   * changing nothing, when the document has no such element to draw.
   */
  explore(iri: string): boolean;
}

export interface OntologyViewerManager {
  /** Resolves after the initial scan (if requested) has completed. */
  readonly ready: Promise<readonly OntologyViewerInstance[]>;
  instances(): readonly OntologyViewerInstance[];
  getInstance(element: HTMLElement): OntologyViewerInstance | undefined;
  /** Manually scan this document or subtree; no MutationObserver is installed. */
  scan(root?: ParentNode): readonly OntologyViewerInstance[];
  destroyAll(): void;
}
