/**
 * The viewer end to end on a headless Cytoscape, for what only shows across
 * modules: when the host hears about selections, and what a search offers.
 */
import { describe, expect, it, vi } from "vitest";
import type { OntologyViewerInstance, OntologyViewerOptions } from "./types";

const cores: Array<{ destroyed(): boolean; elements(selector?: string): { length: number }; getElementById(id: string): { select(): void; emit(event: string): void } }> = [];
vi.mock("cytoscape", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: ((options: object) => unknown) & { use: (plugin: unknown) => void } }).default;
  const headless = (options: object) => {
    const core = real({ ...options, container: undefined, headless: true, styleEnabled: true });
    cores.push(core as (typeof cores)[number]);
    return core;
  };
  headless.use = real.use.bind(real);
  return { default: headless };
});
const { createViewer } = await import("./viewer");

const EX = "http://ex.org/";
const TTL = `@prefix : <${EX}> . @prefix owl: <http://www.w3.org/2002/07/owl#> .
:T a owl:Class . :a a :T ; :p :b . :b a :T .`;
const A = `${EX}a`;
const B = `${EX}b`;

function make(options: OntologyViewerOptions, turtle = TTL): OntologyViewerInstance {
  document.body.replaceChildren();
  cores.length = 0;
  const source = document.createElement("pre");
  document.body.appendChild(source);
  return createViewer(source, turtle, { locale: "en", baseIri: EX, ...options }, () => undefined);
}

const live = () => cores.filter((core) => !core.destroyed()).length;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const button = (viewer: OntologyViewerInstance, selector: string) => viewer.container.querySelector<HTMLButtonElement>(selector)!;

describe("onSelectionChange", () => {
  it("is heard after the viewer is built, so the host can use the instance", async () => {
    const calls: Array<string | undefined> = [];
    let viewer: OntologyViewerInstance | undefined;
    viewer = make({ startIri: A, defaultView: "triples", onSelectionChange: (id) => {
      calls.push(id);
      viewer!.fit();
    } });
    expect(calls).toEqual([]);
    await settle();
    expect(calls).toEqual([A]);
  });

  it("survives a host that destroys the viewer or calls explore() from the callback", async () => {
    let viewer: OntologyViewerInstance;
    viewer = make({ startIri: A, onSelectionChange: () => viewer.destroy() });
    button(viewer, ".ov-btn-triples").click();
    await settle();
    expect(viewer.status).toBe("destroyed");
    expect(live()).toBe(0);

    let once = false;
    viewer = make({ startIri: A, onSelectionChange: () => {
      if (once) return;
      once = true;
      viewer.explore(B);
    } });
    button(viewer, ".ov-btn-triples").click();
    await settle();
    expect(live()).toBe(1);
  });

  it("keeps drawing when the host's callback throws", async () => {
    const onError = vi.fn();
    window.addEventListener("error", onError);
    const viewer = make({ startIri: A, onSelectionChange: () => { throw new Error("host"); } });
    expect(viewer.explore(B)).toBe(true);
    expect(live()).toBe(1);
    expect(cores[0].elements("node").length).toBeGreaterThan(0);
    await settle();
    window.removeEventListener("error", onError);
  });

  it("is cleared when an update fails or empties the document", async () => {
    const calls: Array<string | undefined> = [];
    const viewer = make({ defaultView: "triples", triplesMode: "all", onSelectionChange: (id) => calls.push(id) });
    cores.at(-1)!.getElementById(A).select();
    await settle();
    await viewer.update("garbage <");
    await settle();
    expect(viewer.status).toBe("error");
    expect(calls).toEqual([A, undefined]);

    await viewer.update(TTL);
    cores.at(-1)!.getElementById(A).select();
    await settle();
    await viewer.update("");
    await settle();
    expect(calls).toEqual([A, undefined, A, undefined]);
  });

  it("reports the startIri root once the reader switches from All to Explore", async () => {
    const calls: Array<string | undefined> = [];
    const viewer = make({ startIri: A, defaultView: "triples", triplesMode: "all", onSelectionChange: (id) => calls.push(id) });
    await settle();
    button(viewer, ".ov-btn-explore").click();
    await settle();
    expect(calls).toEqual([A]);
    expect(cores.at(-1)!.elements(":selected").length).toBe(1);
  });

  it("clears the Inspector when a redraw drops the selection", async () => {
    const calls: Array<string | undefined> = [];
    const viewer = make({ defaultView: "triples", triplesMode: "all", theme: "auto", onSelectionChange: (id) => calls.push(id) });
    cores.at(-1)!.getElementById(A).select();
    await settle();
    expect(viewer.container.querySelector(".ov-inspector h3")?.textContent).toBe("a");
    button(viewer, ".ov-btn-schema").click();
    button(viewer, ".ov-btn-triples").click();
    await settle();
    expect(calls.at(-1)).toBeUndefined();
    expect(viewer.container.querySelector(".ov-inspector h3")).toBeNull();
  });
});

describe("triples search in the Explore mode", () => {
  it("offers only elements that can be a starting point", () => {
    const viewer = make({ defaultView: "triples" });
    const input = viewer.container.querySelector<HTMLInputElement>(".ov-search")!;
    input.value = "class";
    input.dispatchEvent(new Event("input"));
    expect(viewer.container.querySelector(".ov-search-empty")).not.toBeNull();
    button(viewer, ".ov-btn-all").click();
    input.value = "class";
    input.dispatchEvent(new Event("input"));
    expect(viewer.container.querySelector(".ov-search-item")?.textContent).toContain("Class");
  });
});

describe("the narrow Inspector sheet", () => {
  // happy-dom lays nothing out, so every root counts as narrow here.
  it("reopens when the reader taps the element that is still selected", () => {
    const viewer = make({ defaultView: "triples", triplesMode: "all" });
    const inspector = viewer.container.querySelector<HTMLElement>(".ov-inspector")!;
    expect(inspector.classList.contains("ov-inspector-collapsed")).toBe(true);
    const node = cores.at(-1)!.getElementById(A);
    node.select();
    expect(inspector.classList.contains("ov-inspector-collapsed")).toBe(false);
    viewer.container.querySelector<HTMLButtonElement>(".ov-inspector-close")!.click();
    expect(inspector.classList.contains("ov-inspector-collapsed")).toBe(true);
    node.emit("tap");
    expect(inspector.classList.contains("ov-inspector-collapsed")).toBe(false);
  });

  it("shows and reports the tapped element, not another that was selected too", async () => {
    const calls: Array<string | undefined> = [];
    const viewer = make({ defaultView: "triples", triplesMode: "all", onSelectionChange: (id) => calls.push(id) });
    const core = cores.at(-1)!;
    core.getElementById(A).select();
    core.getElementById(B).select();
    await settle();
    expect(viewer.container.querySelector(".ov-inspector h3")?.textContent).toBe("b");
    core.getElementById(A).emit("tap");
    await settle();
    expect(viewer.container.querySelector(".ov-inspector h3")?.textContent).toBe("a");
    expect(calls).toEqual([A, B, A]);
  });
});
