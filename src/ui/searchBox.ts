/** The toolbar search: its dropdown of results, and the hint for the view on screen. */
import type { Messages } from "../locale";
import type { SearchResult } from "../search";
import { button, element } from "./dom";

export interface SearchBoxDeps {
  doc: Document;
  input: HTMLInputElement;
  results: HTMLElement;
  messages: Messages;
  /** Results for the view on screen. */
  find: (query: string) => SearchResult[];
  onSelect: (result: SearchResult) => void;
  /** The query was emptied or the search escaped: undo what results showed. */
  onClear: () => void;
}

export interface SearchBox {
  install: (signal: AbortSignal) => void;
  close: () => void;
  /** Words the hint for the schema view (classes, relations, properties) or the triples view (and elements). */
  setView: (view: "schema" | "triples") => void;
}

export function createSearchBox(deps: SearchBoxDeps): SearchBox {
  const { doc, input, results, messages } = deps;

  const close = (): void => {
    input.value = "";
    results.hidden = true;
  };

  const select = (result: SearchResult): void => {
    close();
    deps.onSelect(result);
  };

  const run = (): void => {
    results.replaceChildren();
    const query = input.value.trim();
    if (!query) {
      results.hidden = true;
      deps.onClear();
      return;
    }
    const found = deps.find(query);
    results.hidden = false;
    if (found.length === 0) {
      const empty = element(doc, "p", "ov-search-empty");
      empty.textContent = messages.noResults;
      results.appendChild(empty);
      return;
    }
    for (const result of found) results.appendChild(resultButton(doc, result, select));
  };

  return {
    install(signal: AbortSignal): void {
      input.addEventListener("input", run, { signal });
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        close();
        deps.onClear();
      }, { signal });
    },
    close,
    setView(view): void {
      const hint = view === "schema" ? messages.searchPlaceholder : messages.searchPlaceholderTriples;
      input.placeholder = hint;
      input.setAttribute("aria-label", hint);
    },
  };
}

function resultButton(doc: Document, result: SearchResult, select: (result: SearchResult) => void): HTMLButtonElement {
  const item = button(doc, `${result.label}, ${result.meta}`, "ov-search-item");
  item.setAttribute("role", "option");
  const label = element(doc, "span", "ov-search-label");
  label.textContent = result.label;
  const meta = element(doc, "span", "ov-search-meta");
  meta.textContent = result.meta;
  item.replaceChildren(label, meta);
  item.addEventListener("click", () => select(result), { once: true });
  return item;
}
