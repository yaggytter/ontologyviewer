import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const P = "https://example.org/people#";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/e2e/explore.html");
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
});

function viewer(page: Page): Locator {
  return page.locator(".ontologyviewer-root").first();
}

interface DrawnGraph {
  ids: string[];
  cards: Record<string, string>;
  rootId: string | undefined;
}

function readGraph(root: Locator): Promise<DrawnGraph> {
  return root.locator(".ov-graph").evaluate((element) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    const nodes = cy.nodes().toArray() as Array<{ id(): string; data(name: string): string; hasClass(name: string): boolean }>;
    return {
      ids: nodes.map((node) => node.id()).sort(),
      cards: Object.fromEntries(nodes.map((node) => [node.id(), node.data("tripleLabel")])),
      rootId: nodes.find((node) => node.hasClass("root"))?.id(),
    };
  });
}

function tapNode(root: Locator, id: string): Promise<void> {
  return root.locator(".ov-graph").evaluate((element, nodeId) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    cy.getElementById(nodeId).emit("tap");
  }, id);
}

async function startFrom(root: Locator, label: string): Promise<void> {
  await root.locator(".ov-exploration-start .ov-exploration-item", { hasText: label }).first().click();
  await expect(root.locator(".ov-exploration-start")).toBeHidden();
}

test("the triples view explores by default and offers where to start", async ({ page }) => {
  const root = viewer(page);
  await expect(root.locator(".ov-btn-explore")).toHaveAttribute("aria-pressed", "true");
  await expect(root.locator(".ov-btn-all")).toHaveAttribute("aria-pressed", "false");
  await expect(root.locator(".ov-exploration-start")).toBeVisible();
  await expect(root.locator(".ov-exploration-start")).toContainText("Where do you want to start?");
  expect((await readGraph(root)).ids).toEqual([]);
  // Nothing drawn yet is still a ready viewer, not an empty document.
  expect(await page.evaluate(() => (window as unknown as { explore: { instance(): { status: string } } }).explore.instance().status)).toBe("ready");
  await expect(root.locator(".ov-stats")).toContainText("Explore: 0 of");
  await expect(root.locator(".ov-btn-export")).toBeDisabled();
  // The list must not steal focus from the host page on load.
  await expect(page.locator("body")).toBeFocused();
});

test("picking a root draws it with its neighbors, values as rows and types as chips", async ({ page }) => {
  const root = viewer(page);
  await root.locator(".ov-exploration-filter").fill("ali");
  await expect(root.locator(".ov-exploration-start .ov-exploration-item")).toHaveCount(1);
  await startFrom(root, "Alice");

  const graph = await readGraph(root);
  expect(graph.rootId).toBe(`${P}alice`);
  expect(graph.ids).toEqual([`${P}alice`, `${P}bob`, `${P}carol`]);
  expect(graph.cards[`${P}alice`]).toContain("«Person»");
  expect(graph.cards[`${P}alice`]).toContain("age: 30");
  // Bob has Dave behind him.
  expect(graph.cards[`${P}bob`]).toContain("(+1)");

  const inspector = root.locator(".ov-inspector");
  await expect(inspector).toContainText("Connections");
  await expect(inspector).toContainText("→ knows (2)");
  await expect(root.locator(".ov-btn-export")).toBeEnabled();
});

test("clicking a node expands it and Back undoes the step", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await tapNode(root, `${P}bob`);
  await expect.poll(async () => (await readGraph(root)).ids).toContain(`${P}dave`);
  await expect(root.locator(".ov-inspector .ov-exploration-title")).toHaveText("Bob");

  await root.locator(".ov-btn-back").click();
  await expect.poll(async () => (await readGraph(root)).ids).not.toContain(`${P}dave`);
});

test("the keyboard expands with Enter and goes back with Backspace, but not while typing", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await root.locator(".ov-graph").evaluate((element, id) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    cy.elements().unselect();
    cy.getElementById(id).select();
  }, `${P}bob`);
  await root.locator(".ov-graph").focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await readGraph(root)).ids).toContain(`${P}dave`);

  // Backspace in the viewer's own search box edits text; it is not Back.
  await root.locator(".ov-search").fill("abc");
  await root.locator(".ov-search").press("Backspace");
  await expect(root.locator(".ov-search")).toHaveValue("ab");
  expect((await readGraph(root)).ids).toContain(`${P}dave`);

  // Keys outside the viewer belong to the host page.
  await page.locator("#host-input").fill("xyz");
  await page.locator("#host-input").press("Backspace");
  expect((await readGraph(root)).ids).toContain(`${P}dave`);

  await root.locator(".ov-graph").focus();
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await readGraph(root)).ids).not.toContain(`${P}dave`);
});

test("the connections list makes a neighbor the root", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await root.locator(".ov-inspector .ov-exploration-item", { hasText: "Carol" }).click();
  await expect.poll(async () => (await readGraph(root)).rootId).toBe(`${P}carol`);
  // Focus stays in the list for keyboard users.
  await expect(root.locator(".ov-inspector .ov-exploration-title")).toBeFocused();
});

test("a type chip roots the exploration at the class, which shows its instances", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await root.locator(".ov-inspector .ov-exploration-chip", { hasText: "Person" }).click();
  await expect.poll(async () => (await readGraph(root)).rootId).toBe(`${P}Person`);
  expect((await readGraph(root)).ids).toEqual(expect.arrayContaining([`${P}alice`, `${P}bob`, `${P}carol`, `${P}dave`]));
});

test("many edges of one predicate collapse into a +N group that opens on click", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Hub");
  const collapsed = await readGraph(root);
  const groupId = collapsed.ids.find((id) => id.startsWith("group:"));
  expect(groupId).toBeDefined();
  expect(collapsed.cards[groupId!]).toBe("+10 more: has");

  await tapNode(root, groupId!);
  await expect.poll(async () => (await readGraph(root)).ids.length).toBe(11);
});

test("schema statements are hidden until switched on", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "knows");
  expect((await readGraph(root)).ids).toEqual([`${P}knows`]);
  await root.locator(".ov-schema-checkbox").check();
  await expect.poll(async () => (await readGraph(root)).ids).toContain(`${P}Person`);
});

test("the toolbar search roots the exploration", async ({ page }) => {
  const root = viewer(page);
  await root.locator(".ov-search").fill("Person");
  await root.locator(".ov-search-item").first().click();
  await expect.poll(async () => (await readGraph(root)).rootId).toBe(`${P}Person`);
});

test("the triples search finds individual elements, roots them in Explore and focuses them in All", async ({ page }) => {
  const root = viewer(page);
  await expect(root.locator(".ov-search")).toHaveAttribute("placeholder", "Search classes, relations, elements…");
  await root.locator(".ov-search").fill("Carol");
  const hit = root.locator(".ov-search-item").first();
  await expect(hit).toContainText("Carol");
  await expect(hit.locator(".ov-search-meta")).toHaveText("Person");
  await hit.click();
  await expect.poll(async () => (await readGraph(root)).rootId).toBe(`${P}carol`);

  await root.locator(".ov-btn-all").click();
  await root.locator(".ov-search").fill("Dave");
  await root.locator(".ov-search-item").first().click();
  const focused = await root.locator(".ov-graph").evaluate((element, id) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    return { selected: cy.$(":selected").map((n: { id(): string }) => n.id()), dimmedDave: cy.getElementById(id).hasClass("dimmed"), dimmedSome: cy.$(".dimmed").length > 0 };
  }, `${P}dave`);
  expect(focused).toEqual({ selected: [`${P}dave`], dimmedDave: false, dimmedSome: true });

  await root.locator(".ov-btn-schema").click();
  await expect(root.locator(".ov-search")).toHaveAttribute("placeholder", "Search classes, relations, properties…");
  await root.locator(".ov-search").fill("Carol");
  await expect(root.locator(".ov-search-empty")).toBeVisible();
});

test("All draws every triple and Explore comes back where it was", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await root.locator(".ov-btn-all").click();
  await expect(root.locator(".ov-btn-all")).toHaveAttribute("aria-pressed", "true");
  await expect(root.locator(".ov-btn-back")).toBeHidden();
  await expect(root.locator(".ov-schema-toggle")).toBeHidden();
  const all = await readGraph(root);
  expect(all.ids.some((id) => id.startsWith("_:literal:"))).toBe(true);

  await root.locator(".ov-btn-explore").click();
  await expect.poll(async () => (await readGraph(root)).rootId).toBe(`${P}alice`);
});

test("All draws every edge, with every node taking up space", async ({ page }) => {
  // Regression: with cytoscape 3.35 and `width: "label"`, whole groups of nodes
  // counted as zero-sized, so none of their edges were drawn.
  const root = viewer(page);
  await root.locator(".ov-btn-all").click();
  await expect(root.locator(".ov-btn-all")).toHaveAttribute("aria-pressed", "true");
  const counts = () => root.locator(".ov-graph").evaluate((element) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    const hidden = (items: Array<{ visible(): boolean }>) => items.filter((item) => !item.visible()).length;
    return { edges: cy.edges().length, hiddenEdges: hidden(cy.edges().toArray()), hiddenNodes: hidden(cy.nodes().toArray()) };
  });
  await expect.poll(async () => (await counts()).edges).toBeGreaterThan(20);
  expect(await counts()).toMatchObject({ hiddenEdges: 0, hiddenNodes: 0 });
});

test("the explore controls appear only in the triples view", async ({ page }) => {
  const root = viewer(page);
  await root.locator(".ov-btn-schema").click();
  await expect(root.locator(".ov-triples-mode")).toBeHidden();
  await expect(root.locator(".ov-exploration-start")).toBeHidden();
  await root.locator(".ov-btn-triples").click();
  await expect(root.locator(".ov-triples-mode")).toBeVisible();
});

test("labels follow the locale's language tag", async ({ page }) => {
  const japanese = page.locator(".ontologyviewer-root").nth(1);
  await japanese.locator(".ov-btn-schema").click();
  await japanese.locator(".ov-graph").evaluate((element) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    cy.nodes().first().select();
  });
  await expect(japanese.locator(".ov-inspector h3")).toContainText("人");
  await expect(japanese.locator(".ov-inspector")).toContainText("人間。");
});

test("the explore mode is accessible, with and without a root", async ({ page }) => {
  const root = viewer(page);
  const before = await new AxeBuilder({ page }).include(".ontologyviewer-root").analyze();
  expect(before.violations).toEqual([]);
  await startFrom(root, "Alice");
  const after = await new AxeBuilder({ page }).include(".ontologyviewer-root").analyze();
  expect(after.violations).toEqual([]);
});

interface ExploreHarness { explore: { instance(): { update(turtle: string): Promise<void>; status: string } } }

test("update() keeps a root the new document still has and drops one it lost", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await page.evaluate(async () => {
    await (window as unknown as ExploreHarness).explore.instance().update(`@prefix : <https://example.org/people#> .
:alice :knows :erin .`);
  });
  await expect.poll(async () => (await readGraph(root)).ids).toEqual([`${P}alice`, `${P}erin`]);

  await page.evaluate(async () => {
    await (window as unknown as ExploreHarness).explore.instance().update(`@prefix : <https://example.org/people#> .
:zoe :knows :yuri .`);
  });
  await expect(root.locator(".ov-exploration-start")).toBeVisible();
  await expect(root.locator(".ov-btn-back")).toBeDisabled();
});

test("an empty update hides the start list behind the empty message", async ({ page }) => {
  const root = viewer(page);
  await expect(root.locator(".ov-exploration-start")).toBeVisible();
  await page.evaluate(async () => {
    await (window as unknown as ExploreHarness).explore.instance().update("");
  });
  await expect(root.locator(".ov-message")).toBeVisible();
  await expect(root.locator(".ov-exploration-start")).toBeHidden();
});

test("Enter on the legend toggles it instead of expanding a node", async ({ page }) => {
  const root = viewer(page);
  await startFrom(root, "Alice");
  await root.locator(".ov-graph").evaluate((element, id) => {
    Reflect.get(element, "_cyreg").cy.getElementById(id).select();
  }, `${P}bob`);
  await root.locator(".ov-legend summary").focus();
  await page.keyboard.press("Enter");
  await expect(root.locator(".ov-legend")).toHaveAttribute("open", "");
  expect((await readGraph(root)).ids).not.toContain(`${P}dave`);
});

test("every way of selecting a node in the Explore mode reports it once", async ({ page }) => {
  const root = viewer(page);
  const seen = () => page.evaluate(() => (window as unknown as { selections: Array<string | null> }).selections);
  const click = async (id: string) => {
    const spot = await root.locator(".ov-graph").evaluate((element, nodeId) => {
      const cy = Reflect.get(element, "_cyreg").cy;
      cy.center(cy.getElementById(nodeId));
      const { x, y } = cy.getElementById(nodeId).renderedPosition();
      const box = element.getBoundingClientRect();
      return { x: box.x + x, y: box.y + y };
    }, id);
    await page.mouse.click(spot.x, spot.y);
  };
  await startFrom(root, "Alice");
  expect(await seen()).toEqual([`${P}alice`]);
  await click(`${P}bob`); // has a hidden neighbor: the click also expands
  await expect.poll(seen).toEqual([`${P}alice`, `${P}bob`]);
  await click(`${P}carol`); // nothing hidden
  await expect.poll(seen).toEqual([`${P}alice`, `${P}bob`, `${P}carol`]);

  // The connections list, the start list, Back, and an empty spot on the canvas.
  await root.locator(".ov-inspector .ov-exploration-item", { hasText: "Alice" }).first().click();
  await expect.poll(seen).toEqual([`${P}alice`, `${P}bob`, `${P}carol`, `${P}alice`]);
  await root.locator(".ov-btn-start").click();
  await startFrom(root, "Hub");
  await expect.poll(seen).toEqual([`${P}alice`, `${P}bob`, `${P}carol`, `${P}alice`, `${P}hub`]);
  await root.locator(".ov-btn-back").click();
  await expect.poll(seen).toEqual([`${P}alice`, `${P}bob`, `${P}carol`, `${P}alice`, `${P}hub`, null]);
  await root.locator(".ov-graph").click({ position: { x: 8, y: 8 } });
  expect(await seen()).toHaveLength(6);
});
