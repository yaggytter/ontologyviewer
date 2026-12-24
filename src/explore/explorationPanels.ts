/**
 * DOM for the triples view's exploration: the list of roots to start from,
 * and the selected node's connections. Built with `textContent` only, since
 * every label comes from an untrusted document.
 */
import type { Messages } from "../locale";
import { appendSubheading, element } from "../ui/dom";
import type { ExploredNode, NeighborGroup, TypeChip } from "./exploreTriples";

export interface StartCallbacks {
  onQuery: (query: string) => void;
  onPickRoot: (id: string) => void;
}

export interface StartContent {
  query: string;
  candidates: readonly ExploredNode[];
}

function fill(template: string, ...values: Array<string | number>): string {
  return values.reduce<string>((text, value, i) => text.replace(`{${i}}`, String(value)), template);
}

function textButton(doc: Document, className: string, text: string, onClick: () => void, title?: string): HTMLButtonElement {
  const result = element(doc, "button", className);
  result.type = "button";
  result.textContent = text;
  if (title) result.title = title;
  result.addEventListener("click", onClick);
  return result;
}

function rootButton(doc: Document, item: TypeChip, meta: string | undefined, onPick: (id: string) => void): HTMLButtonElement {
  const result = textButton(doc, "ov-exploration-item", "", () => onPick(item.id), item.id);
  const label = element(doc, "span", "ov-exploration-item-label");
  label.textContent = item.label;
  result.appendChild(label);
  if (meta) {
    const metaText = element(doc, "span", "ov-exploration-item-meta");
    metaText.textContent = meta;
    result.appendChild(metaText);
  }
  return result;
}

function list(doc: Document): HTMLElement {
  const result = element(doc, "div", "ov-exploration-list");
  result.setAttribute("role", "list");
  return result;
}

/** Puts `child` in `list` as a list item, as `role="list"` requires. */
function appendItem(list: HTMLElement, child: HTMLElement): void {
  const item = element(list.ownerDocument, "div", "ov-exploration-list-item");
  item.setAttribute("role", "listitem");
  item.appendChild(child);
  list.appendChild(item);
}

function hint(doc: Document, text: string): HTMLParagraphElement {
  const result = element(doc, "p", "ov-inspector-empty");
  result.textContent = text;
  return result;
}

/** Fills the "where to start" overlay. Keeps the filter input so typing is not interrupted. */
export function renderExplorationStart(container: HTMLElement, messages: Messages, content: StartContent, callbacks: StartCallbacks): void {
  const doc = container.ownerDocument;
  let input = container.querySelector<HTMLInputElement>("input.ov-exploration-filter");
  if (!input) {
    container.replaceChildren();
    const field = element(doc, "input", "ov-exploration-filter");
    field.type = "search";
    field.placeholder = messages.explorationFilterPlaceholder;
    field.setAttribute("aria-label", messages.explorationFilterPlaceholder);
    field.addEventListener("input", () => callbacks.onQuery(field.value));
    const title = element(doc, "h3", "ov-exploration-title");
    title.textContent = messages.explorationStartTitle;
    const intro = element(doc, "p", "ov-inspector-desc");
    intro.textContent = messages.explorationStartHint;
    container.append(title, intro, field, element(doc, "div", "ov-exploration-lists"));
    input = field;
  }
  if (input.value !== content.query) input.value = content.query;
  const lists = container.querySelector<HTMLElement>(".ov-exploration-lists")!;
  lists.replaceChildren();
  appendSubheading(doc, lists, messages.explorationCandidates);
  if (content.candidates.length === 0) {
    lists.appendChild(hint(doc, messages.explorationNoCandidates));
    return;
  }
  const items = list(doc);
  for (const candidate of content.candidates) {
    const meta = fill(messages.explorationConnectionCount, candidate.hiddenNeighborCount);
    appendItem(items, rootButton(doc, candidate, meta, callbacks.onPickRoot));
  }
  lists.appendChild(items);
}

/** What the drawing shows of the selected node's neighbors. */
export interface DrawnState {
  /** A drawn neighbor's state, or undefined when it is not drawn. */
  neighbor: (id: string) => { hiddenNeighborCount: number; isExpanded: boolean } | undefined;
  /** Members of a collapsed "+N" group not drawn yet; 0 when the group is not collapsed. */
  collapsedCount: (groupId: string) => number;
}

export interface ConnectionsCallbacks {
  onPickRoot: (id: string) => void;
  onExpand: (id: string) => void;
  /** The `linkIris` link for the selected element, if it has one. */
  linkFor?: (node: ExploredNode) => HTMLElement | undefined;
}

/** Fills `container` with the selected node's types, values and connections. */
/** Holds the `linkIris` link under the element's name. */
export function linkRow(doc: Document, link: HTMLElement): HTMLElement {
  const row = element(doc, "p", "ov-iri-link-row");
  row.appendChild(link);
  return row;
}

export function renderConnections(
  container: HTMLElement,
  messages: Messages,
  node: ExploredNode | undefined,
  groups: readonly NeighborGroup[],
  callbacks: ConnectionsCallbacks,
  drawn: DrawnState,
): void {
  const doc = container.ownerDocument;
  if (!node) {
    container.appendChild(hint(doc, messages.explorationSelectHint));
    return;
  }
  // tabindex -1 lets the list take focus back after it is rebuilt.
  const title = element(doc, "h3", "ov-exploration-title");
  title.textContent = node.label;
  title.title = node.id;
  title.tabIndex = -1;
  container.appendChild(title);
  const link = callbacks.linkFor?.(node);
  if (link) container.appendChild(linkRow(doc, link));
  if (node.comment) {
    const description = element(doc, "p", "ov-inspector-desc");
    description.textContent = node.comment;
    container.appendChild(description);
  }
  const actions = element(doc, "div", "ov-exploration-actions");
  if (!node.isExpanded && node.hiddenNeighborCount > 0) {
    actions.appendChild(textButton(doc, "ov-toolbar-btn", fill(messages.explorationExpand, node.hiddenNeighborCount), () => callbacks.onExpand(node.id)));
  }
  if (!node.isRoot) {
    actions.appendChild(textButton(doc, "ov-toolbar-btn", messages.explorationMakeRoot, () => callbacks.onPickRoot(node.id)));
  }
  if (actions.childElementCount > 0) container.appendChild(actions);

  appendTypes(container, messages, node, callbacks);
  appendValues(container, messages, node);
  for (const group of groups) appendGroup(container, messages, group, callbacks, drawn);
}

function appendTypes(container: HTMLElement, messages: Messages, node: ExploredNode, callbacks: ConnectionsCallbacks): void {
  if (node.typeChips.length === 0) return;
  const doc = container.ownerDocument;
  appendSubheading(doc, container, messages.explorationTypes);
  const chips = element(doc, "div", "ov-exploration-chips");
  for (const chip of node.typeChips) {
    if (chip.explorable) {
      chips.appendChild(textButton(doc, "ov-exploration-chip", chip.label, () => callbacks.onPickRoot(chip.id), chip.id));
    } else {
      const label = element(doc, "span", "ov-exploration-chip ov-exploration-chip-static");
      label.textContent = chip.label;
      label.title = chip.id;
      chips.appendChild(label);
    }
  }
  container.appendChild(chips);
}

function appendValues(container: HTMLElement, messages: Messages, node: ExploredNode): void {
  if (node.rows.length === 0) return;
  const doc = container.ownerDocument;
  appendSubheading(doc, container, messages.explorationValues);
  const values = element(doc, "ul", "ov-prop-list");
  for (const row of node.rows) {
    const item = doc.createElement("li");
    item.textContent = row;
    values.appendChild(item);
  }
  container.appendChild(values);
}

function appendGroup(container: HTMLElement, messages: Messages, group: NeighborGroup, callbacks: ConnectionsCallbacks, drawn: DrawnState): void {
  const doc = container.ownerDocument;
  const arrow = group.direction === "out" ? "→" : "←";
  const direction = group.direction === "out" ? messages.explorationOutgoing : messages.explorationIncoming;
  const heading = element(doc, "h4", "ov-exploration-predicate");
  heading.textContent = `${arrow} ${group.predicateLabel} (${group.items.length})`;
  heading.setAttribute("aria-label", `${direction}: ${group.predicateLabel} (${group.items.length})`);
  container.appendChild(heading);
  const items = list(doc);
  for (const item of group.items) items.appendChild(connectionRow(doc, item, messages, callbacks, drawn));
  const collapsed = drawn.collapsedCount(group.groupId);
  if (collapsed > 0) {
    appendItem(items, textButton(doc, "ov-toolbar-btn ov-exploration-more", fill(messages.explorationShowMore, collapsed), () => callbacks.onExpand(group.groupId)));
  }
  container.appendChild(items);
}

/**
 * One neighbor: its name makes it the root, and when it is drawn with more
 * behind it, a second button expands it in place — the keyboard's way to
 * grow the drawing, since the canvas cannot focus a single node.
 */
function connectionRow(doc: Document, item: TypeChip, messages: Messages, callbacks: ConnectionsCallbacks, drawn: DrawnState): HTMLElement {
  const state = drawn.neighbor(item.id);
  const row = element(doc, "div", "ov-exploration-row");
  row.setAttribute("role", "listitem");
  row.appendChild(rootButton(doc, item, undefined, callbacks.onPickRoot));
  if (state && !state.isExpanded && state.hiddenNeighborCount > 0) {
    const text = fill(messages.explorationExpand, state.hiddenNeighborCount);
    const expand = textButton(doc, "ov-exploration-expand", text, () => callbacks.onExpand(item.id));
    expand.setAttribute("aria-label", `${item.label}: ${text}`);
    row.appendChild(expand);
  }
  return row;
}
