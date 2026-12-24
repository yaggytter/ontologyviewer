import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseTurtle } from "../rdf/parser";
import { buildGraphModel } from "../rdf/graphModel";
import { getMessages } from "../locale";
import { createDom, type ViewerDom } from "../ui/dom";
import type { ViewMode } from "../types";
import { createExplorationController, type ExplorationController } from "./explorationController";
import { GROUP_THRESHOLD } from "./exploreTriples";
import { iriLink } from "../ui/iriLink";

const EX = "http://ex.org/";
const messages = getMessages("en");
const TTL = `@prefix ex: <${EX}> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
ex:Person a owl:Class .
ex:alice a ex:Person ; rdfs:label "Alice" ; ex:age 30 ; ex:knows ex:bob .
ex:bob a ex:Person ; ex:knows ex:dave .
ex:knows rdfs:domain ex:Person .
ex:hub ${Array.from({ length: GROUP_THRESHOLD + 2 }, (_, i) => `ex:has ex:i${i}`).join(" ; ")} .`;

interface Harness {
  dom: ViewerDom;
  controller: ExplorationController;
  view: { current: ViewMode };
  onModeChange: ReturnType<typeof vi.fn>;
  onExplorationChange: ReturnType<typeof vi.fn>;
  onSelectionChange: ReturnType<typeof vi.fn>;
  onReaderPick: ReturnType<typeof vi.fn>;
  abort: AbortController;
}

function setup(initialMode: "explore" | "all" = "explore", linkFor?: (node: { id: string; label: string }) => HTMLElement | undefined): Harness {
  document.body.replaceChildren();
  const root = document.createElement("section");
  root.className = "ontologyviewer-root";
  document.body.appendChild(root);
  const dom = createDom(document, root, messages, "fcose");
  const view = { current: "triples" as ViewMode };
  const onModeChange = vi.fn();
  const onExplorationChange = vi.fn();
  const onSelectionChange = vi.fn();
  const onReaderPick = vi.fn();
  const controller = createExplorationController({
    elements: dom.exploration,
    messages,
    initialMode,
    getRenderedView: () => view.current,
    inspector: dom.inspector,
    resetInspector: () => dom.inspector.replaceChildren(),
    onModeChange,
    onExplorationChange,
    onSelectionChange,
    onReaderPick,
    linkFor,
  });
  const abort = new AbortController();
  controller.install(abort.signal);
  controller.setGraph(buildGraphModel(parseTurtle(TTL, EX).quads));
  controller.refreshChrome();
  return { dom, controller, view, onModeChange, onExplorationChange, onSelectionChange, onReaderPick, abort };
}

function buttonWithText(container: HTMLElement, text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  if (!found) throw new Error(`no button "${text}"`);
  return found;
}

describe("exploration controller", () => {
  let h: Harness;
  beforeEach(() => {
    h = setup();
  });

  it("shows the start list and the explore controls in the triples view", () => {
    const { exploration } = h.dom;
    expect(exploration.startOverlay.hidden).toBe(false);
    expect(exploration.modeGroup.hidden).toBe(false);
    expect(exploration.exploreButton.getAttribute("aria-pressed")).toBe("true");
    expect(exploration.backButton.disabled).toBe(true);
    expect(exploration.startButton.hidden).toBe(true);
    expect(exploration.startOverlay.textContent).toContain("Where do you want to start?");
    expect(h.dom.inspector.textContent).toContain("Select a node");
  });

  it("hides everything outside the triples view", () => {
    h.view.current = "schema";
    h.controller.refreshChrome();
    expect(h.controller.isExploring()).toBe(false);
    expect(h.dom.exploration.modeGroup.hidden).toBe(true);
    expect(h.dom.exploration.startOverlay.hidden).toBe(true);
    expect(h.dom.exploration.schemaToggle.hidden).toBe(true);
  });

  it("roots from the start list, keeps focus in the side list, and goes back", () => {
    buttonWithText(h.dom.exploration.startOverlay, "Alice").click();
    expect(h.controller.view().nodes.map((n) => n.id).sort()).toEqual([`${EX}alice`, `${EX}bob`]);
    expect(h.controller.selectedId()).toBe(`${EX}alice`);
    expect(h.onExplorationChange).toHaveBeenCalledTimes(1);
    expect(h.dom.exploration.startOverlay.hidden).toBe(true);
    expect(h.dom.inspector.textContent).toContain("age: 30");
    expect(document.activeElement?.className).toBe("ov-exploration-title");

    h.controller.expand(`${EX}bob`);
    expect(h.controller.view().nodes.map((n) => n.id)).toContain(`${EX}dave`);
    h.dom.exploration.backButton.click();
    expect(h.controller.view().nodes.map((n) => n.id)).not.toContain(`${EX}dave`);
  });

  it("filters the start list as the reader types", () => {
    const input = h.dom.exploration.startOverlay.querySelector<HTMLInputElement>("input")!;
    input.value = "nothing-matches";
    input.dispatchEvent(new Event("input"));
    expect(h.dom.exploration.startOverlay.textContent).toContain("No elements match.");
    expect(h.dom.exploration.startOverlay.querySelector("input")).toBe(input);
  });

  it("does not add a Back step for a node with nothing behind it", () => {
    h.controller.pickRoot(`${EX}alice`);
    h.onExplorationChange.mockClear();
    h.controller.expand(`${EX}alice`);
    h.controller.expand(`${EX}nowhere`);
    expect(h.onExplorationChange).not.toHaveBeenCalled();
  });

  it("re-syncs the canvas when the current root is picked again", () => {
    h.controller.pickRoot(`${EX}alice`);
    h.onExplorationChange.mockClear();
    h.controller.pickRoot(`${EX}alice`);
    expect(h.onExplorationChange).toHaveBeenCalledTimes(1);
  });

  it("ignores a root it cannot draw", () => {
    h.controller.pickRoot("http://www.w3.org/2002/07/owl#Class");
    expect(h.controller.view().nodes).toEqual([]);
    expect(h.controller.selectedId()).toBeUndefined();
  });

  it("expands from the connections list and opens +N groups", () => {
    h.controller.pickRoot(`${EX}hub`);
    expect(h.controller.view().groups).toHaveLength(1);
    buttonWithText(h.dom.inspector, `Show ${GROUP_THRESHOLD + 2} more`).click();
    expect(h.controller.view().groups).toEqual([]);

    h.controller.pickRoot(`${EX}alice`);
    buttonWithText(h.dom.inspector, "Expand (+1)").click();
    expect(h.controller.selectedId()).toBe(`${EX}bob`);
    expect(h.controller.view().nodes.map((n) => n.id)).toContain(`${EX}dave`);
  });

  it("roots at a class from its type chip", () => {
    h.controller.pickRoot(`${EX}alice`);
    buttonWithText(h.dom.inspector, "Person").click();
    expect(h.controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}Person`);
  });

  it("makes a neighbor the root from the connections list", () => {
    h.controller.pickRoot(`${EX}alice`);
    h.controller.select(`${EX}bob`);
    buttonWithText(h.dom.inspector, "Start from here").click();
    expect(h.controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}bob`);
  });

  it("roots from a search hit, or opens the filtered start list", () => {
    h.controller.rootFromSearch(["http://nowhere/", `${EX}Person`], "Person");
    expect(h.controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}Person`);

    h.controller.rootFromSearch(["http://nowhere/"], "zzz");
    expect(h.dom.exploration.startOverlay.hidden).toBe(false);
    expect(h.dom.exploration.startOverlay.querySelector("input")?.value).toBe("zzz");
    expect(h.controller.closeStart()).toBe(true);
    expect(h.controller.closeStart()).toBe(false);
    expect(h.dom.exploration.startOverlay.hidden).toBe(true);
  });

  it("toggles the start list over a drawing", () => {
    h.controller.pickRoot(`${EX}alice`);
    expect(h.dom.exploration.startButton.hidden).toBe(false);
    h.dom.exploration.startButton.click();
    expect(h.dom.exploration.startOverlay.hidden).toBe(false);
    expect(h.dom.exploration.startButton.getAttribute("aria-pressed")).toBe("true");
  });

  it("switches between Explore and All", () => {
    h.dom.exploration.allButton.click();
    expect(h.controller.triplesMode()).toBe("all");
    expect(h.controller.isExploring()).toBe(false);
    expect(h.onModeChange).toHaveBeenCalledTimes(1);
    expect(h.dom.exploration.backButton.hidden).toBe(true);
    h.dom.exploration.allButton.click();
    expect(h.onModeChange).toHaveBeenCalledTimes(1);
    h.dom.exploration.exploreButton.click();
    expect(h.controller.triplesMode()).toBe("explore");
  });

  it("draws schema statements when switched on", () => {
    h.controller.pickRoot(`${EX}knows`);
    expect(h.controller.view().nodes).toHaveLength(1);
    h.dom.exploration.schemaCheckbox.checked = true;
    h.dom.exploration.schemaCheckbox.dispatchEvent(new Event("change"));
    expect(h.controller.view().nodes.map((n) => n.id)).toContain(`${EX}Person`);
    expect(h.onModeChange).toHaveBeenCalled();
  });

  it("keeps the root over a new document that still has it", () => {
    h.controller.pickRoot(`${EX}alice`);
    h.controller.setGraph(buildGraphModel(parseTurtle(`@prefix ex: <${EX}> . ex:alice ex:knows ex:erin .`, EX).quads));
    expect(h.controller.view().nodes.map((n) => n.id).sort()).toEqual([`${EX}alice`, `${EX}erin`]);
    expect(h.controller.isExplorable(`${EX}erin`)).toBe(true);
    expect(h.controller.explorableCount()).toBe(2);
  });

  it("stops listening once its signal aborts", () => {
    h.abort.abort();
    h.dom.exploration.allButton.click();
    expect(h.controller.triplesMode()).toBe("explore");
  });

  it("starts in the All mode when asked", () => {
    const all = setup("all");
    expect(all.controller.isExploring()).toBe(false);
    expect(all.dom.exploration.allButton.getAttribute("aria-pressed")).toBe("true");
    expect(all.dom.exploration.startOverlay.hidden).toBe(true);
  });

  describe("selection reporting", () => {
    const reported = () => h.onSelectionChange.mock.calls.map(([id]) => id);

    it("reports a root picked from the start list", () => {
      buttonWithText(h.dom.exploration.startOverlay, "Alice").click();
      expect(reported()).toEqual([`${EX}alice`]);
    });

    it("reports a neighbor expanded or rooted from the connections list", () => {
      h.controller.pickRoot(`${EX}alice`);
      h.onSelectionChange.mockClear();
      buttonWithText(h.dom.inspector, "Expand (+1)").click();
      buttonWithText(h.dom.inspector, "dave").click();
      expect(reported()).toEqual([`${EX}bob`, `${EX}dave`]);
    });

    it("reports a deselection when Back removes the selected node", () => {
      h.controller.pickRoot(`${EX}alice`);
      h.controller.expand(`${EX}bob`);
      h.controller.select(`${EX}dave`);
      h.onSelectionChange.mockClear();
      h.dom.exploration.backButton.click();
      expect(reported()).toEqual([undefined]);
    });

    it("reports a deselection when the mode changes, and nothing for a repeated select", () => {
      h.controller.pickRoot(`${EX}alice`);
      h.controller.select(`${EX}alice`);
      h.dom.exploration.allButton.click();
      expect(reported()).toEqual([`${EX}alice`, undefined]);
    });
  });

  describe("goTo", () => {
    it("seeds a root with no Back step, keeping the view and the mode, without drawing on its own", () => {
      const all = setup("all");
      all.view.current = "schema";
      expect(all.controller.goTo(`${EX}alice`, "seed")).toBe(true);
      expect(all.controller.triplesMode()).toBe("all");
      expect(all.controller.selectedId()).toBe(`${EX}alice`);
      expect(all.onExplorationChange).not.toHaveBeenCalled();
      expect(all.onModeChange).not.toHaveBeenCalled();
      all.view.current = "triples";
      all.dom.exploration.exploreButton.click();
      expect(all.controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}alice`);
      expect(all.dom.exploration.backButton.disabled).toBe(true);
    });

    it("switches to the Explore mode when stepping", () => {
      const all = setup("all");
      expect(all.controller.goTo(`${EX}alice`, "step")).toBe(true);
      expect(all.controller.triplesMode()).toBe("explore");
    });

    it("steps to a root like a pick on screen, so Back returns", () => {
      h.controller.pickRoot(`${EX}bob`);
      expect(h.controller.goTo(`${EX}alice`, "step")).toBe(true);
      h.controller.refreshChrome();
      expect(h.dom.exploration.backButton.disabled).toBe(false);
      h.controller.back();
      expect(h.controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}bob`);
    });

    it("refuses an IRI the document cannot draw, changing nothing", () => {
      h.controller.pickRoot(`${EX}bob`);
      expect(h.controller.goTo("http://nowhere/", "step")).toBe(false);
      expect(h.controller.goTo("http://www.w3.org/2002/07/owl#Class", "seed")).toBe(false);
      expect(h.controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}bob`);
    });
  });

  it("tells the viewer when the reader picks from a list, before the drawing moves, and not otherwise", () => {
    const order: string[] = [];
    h.onReaderPick.mockImplementation(() => order.push("pick"));
    h.onExplorationChange.mockImplementation(() => order.push("draw"));
    buttonWithText(h.dom.exploration.startOverlay, "Alice").click();
    expect(order).toEqual(["pick", "draw"]);
    h.controller.refreshChrome();
    h.controller.pickRoot(`${EX}bob`);
    h.controller.goTo(`${EX}alice`, "step");
    h.controller.refreshChrome(); // what the viewer does after goTo
    expect(h.onReaderPick).toHaveBeenCalledTimes(1);
    buttonWithText(h.dom.inspector, "Expand (+1)").click();
    expect(h.onReaderPick).toHaveBeenCalledTimes(2);
  });

  describe("linkIris", () => {
    it("shows the Open link under the selected element's name only when asked", () => {
      const linked = setup("explore", (node) => iriLink(document, { ...node, kind: "individual" }, messages));
      linked.controller.pickRoot(`${EX}alice`);
      const link = linked.dom.inspector.querySelector<HTMLAnchorElement>(".ov-iri-link")!;
      expect(link.href).toBe(`${EX}alice`);
      expect(link.getAttribute("aria-label")).toBe("Open Alice in a new tab");
      expect(link.closest(".ov-iri-link-row")?.previousElementSibling?.textContent).toBe("Alice");

      const plain = setup();
      plain.controller.pickRoot(`${EX}alice`);
      expect(plain.dom.inspector.querySelector(".ov-iri-link")).toBeNull();
    });
  });
});
