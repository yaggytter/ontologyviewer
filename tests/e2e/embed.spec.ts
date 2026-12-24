import { expect, test, type Locator, type Page } from "@playwright/test";

const ARTICLE = "https://example.org/blog/shacl-rules";
const KG = "https://example.org/kg#";

async function open(page: Page, width = 1200): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/tests/e2e/embed.html");
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
}

function viewer(page: Page, id: string): Locator {
  return page.locator(`#${id} + .ontologyviewer-root`);
}

function drawn(root: Locator): Promise<{ ids: string[]; rootId: string | undefined }> {
  return root.locator(".ov-graph").evaluate((element) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    const nodes = cy.nodes().toArray() as Array<{ id(): string; hasClass(name: string): boolean }>;
    return { ids: nodes.map((n) => n.id()).sort(), rootId: nodes.find((n) => n.hasClass("root"))?.id() };
  });
}

test.describe("startIri", () => {
  test("draws the given element at once, with no start list, no Back step and no focus taken", async ({ page }) => {
    await open(page);
    const root = viewer(page, "start");
    await expect.poll(async () => (await drawn(root)).rootId).toBe(ARTICLE);
    await expect(root.locator(".ov-exploration-start")).toBeHidden();
    await expect(root.locator(".ov-btn-back")).toBeDisabled();
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  });

  test("falls back to the start list when the document lacks it", async ({ page }) => {
    await open(page);
    const root = viewer(page, "missing");
    await expect(root.locator(".ov-exploration-start")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { embed: { instance(id: string): { status: string } } }).embed.instance("missing").status)).toBe("ready");
  });

  test("leaves the default view alone and starts there when the Explore mode opens", async ({ page }) => {
    await open(page);
    const root = viewer(page, "schema-first");
    await expect(root.locator(".ov-btn-schema")).toHaveAttribute("aria-pressed", "true");
    await root.locator(".ov-btn-triples").click();
    await expect.poll(async () => (await drawn(root)).rootId).toBe(`${KG}alice`);
  });
});

test.describe("explore()", () => {
  test("roots the exploration from any view, Back returns, and an unknown IRI changes nothing", async ({ page }) => {
    await open(page);
    const root = viewer(page, "schema-first");
    const call = (iri: string) => page.evaluate((target) => (window as unknown as { embed: { instance(id: string): { explore(iri: string): boolean } } }).embed.instance("schema-first").explore(target), iri);
    expect(await call(`${KG}bob`)).toBe(true);
    await expect(root.locator(".ov-btn-triples")).toHaveAttribute("aria-pressed", "true");
    await expect(root.locator(".ov-btn-explore")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await drawn(root)).rootId).toBe(`${KG}bob`);
    expect(await call("https://example.org/nowhere")).toBe(false);
    expect((await drawn(root)).rootId).toBe(`${KG}bob`);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
    await root.locator(".ov-btn-back").click();
    await expect.poll(async () => (await drawn(root)).rootId).toBe(`${KG}alice`);
  });

  test("throws once the instance is destroyed", async ({ page }) => {
    await open(page);
    const message = await page.evaluate(() => {
      const instance = (window as unknown as { embed: { instance(id: string): { destroy(): void; explore(iri: string): boolean } } }).embed.instance("missing");
      instance.destroy();
      try {
        instance.explore("https://example.org/kg#a");
        return "no error";
      } catch (error) {
        return (error as Error).message;
      }
    });
    expect(message).toContain("destroyed");
  });
});

/** Page coordinates of the middle of a card's visible part: the readable zoom may crop cards. */
async function visibleCenter(root: Locator, id: string): Promise<[number, number]> {
  await root.locator(".ov-graph").scrollIntoViewIfNeeded();
  return root.locator(".ov-graph").evaluate((element, nodeId) => {
    const cy = Reflect.get(element, "_cyreg").cy;
    const card = cy.getElementById(nodeId).renderedBoundingBox();
    const box = element.getBoundingClientRect();
    const top = Math.max(card.y1, 0);
    const bottom = Math.min(card.y2, box.height);
    const left = Math.max(card.x1, 0);
    const right = Math.min(card.x2, box.width);
    return [box.x + (left + right) / 2, box.y + (top + bottom) / 2] as [number, number];
  }, id);
}

/** Page-space boxes of a node's card, the canvas and the Inspector. */
function boxes(root: Locator, id: string) {
  return root.evaluate((element, nodeId) => {
    const graph = element.querySelector<HTMLElement>(".ov-graph")!;
    const cy = Reflect.get(graph, "_cyreg").cy;
    const card = cy.getElementById(nodeId).renderedBoundingBox();
    const g = graph.getBoundingClientRect();
    const inspector = element.querySelector<HTMLElement>(".ov-inspector")!;
    const i = inspector.getBoundingClientRect();
    const shown = getComputedStyle(inspector).display !== "none" && !inspector.hidden;
    return {
      card: { top: g.top + card.y1, bottom: g.top + card.y2, left: g.left + card.x1, right: g.left + card.x2 },
      graph: { top: g.top, bottom: g.bottom, left: g.left, right: g.right },
      inspector: shown ? { top: i.top, bottom: i.bottom, left: i.left, right: i.right } : undefined,
    };
  }, id);
}

for (const width of [700, 375, 320]) {
  test(`at ${width}px the first drawing's root is on screen and the Inspector waits for the reader`, async ({ page }) => {
    await open(page, width);
    const root = viewer(page, "start");
    await expect.poll(async () => (await drawn(root)).rootId).toBe(ARTICLE);
    const first = await boxes(root, ARTICLE);
    expect(first.inspector).toBeUndefined();
    expect(first.card.top).toBeGreaterThanOrEqual(first.graph.top);
    expect(first.card.bottom).toBeLessThanOrEqual(first.graph.bottom);
    expect(first.card.left).toBeGreaterThanOrEqual(first.graph.left);
    expect(first.card.right).toBeLessThanOrEqual(first.graph.right);

    // A click on the root card opens the sheet and lifts the card above it.
    await page.mouse.click(...(await visibleCenter(root, ARTICLE)));
    await expect(root.locator(".ov-inspector")).toBeVisible();
    await expect.poll(async () => {
      const after = await boxes(root, ARTICLE);
      return after.inspector !== undefined && after.card.bottom <= after.inspector.top && after.card.top >= after.graph.top;
    }).toBe(true);

    // Closing only hides the sheet; the diagram does not move.
    const before = await boxes(root, ARTICLE);
    await root.locator(".ov-inspector-close").click();
    await expect(root.locator(".ov-inspector")).toBeHidden();
    expect((await boxes(root, ARTICLE)).card).toEqual(before.card);

    // The next selection opens it again.
    await page.mouse.click(...(await visibleCenter(root, ARTICLE)));
    await expect(root.locator(".ov-inspector")).toBeVisible();
  });
}

test("at a wide width the Inspector stays a side column, as before", async ({ page }) => {
  await open(page, 1200);
  const root = viewer(page, "start");
  await expect.poll(async () => (await drawn(root)).rootId).toBe(ARTICLE);
  const wide = await boxes(root, ARTICLE);
  expect(wide.inspector).toBeDefined();
  expect(wide.inspector!.left).toBeGreaterThanOrEqual(wide.graph.right - 1);
});

test("at 700px a click that expands refits the drawing above the open sheet", async ({ page }) => {
  await open(page, 700);
  const root = viewer(page, "start");
  await expect.poll(async () => (await drawn(root)).rootId).toBe(ARTICLE);
  await page.mouse.click(...(await visibleCenter(root, `${KG}owl`)));
  await expect.poll(async () => (await drawn(root)).ids).toContain("https://example.org/blog/owl-intro");
  await expect(root.locator(".ov-inspector")).toBeVisible();
  await expect.poll(async () => {
    const after = await boxes(root, `${KG}owl`);
    return after.inspector !== undefined && after.card.bottom <= after.inspector.top;
  }).toBe(true);
});

test.describe("linkIris", () => {
  test("shows a safe Open link for http(s) elements in both triples modes, and nothing else", async ({ page }) => {
    await open(page);
    const root = viewer(page, "start");
    await expect.poll(async () => (await drawn(root)).rootId).toBe(ARTICLE);
    const link = root.locator(".ov-inspector .ov-iri-link");
    await expect(link).toHaveAttribute("href", ARTICLE);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(root.getByRole("link", { name: "Open Writing SHACL rules in a new tab" })).toBeVisible();

    // The javascript: IRI is drawn but never linked.
    await page.evaluate(() => (window as unknown as { embed: { instance(id: string): { explore(iri: string): boolean } } }).embed.instance("start").explore("javascript:alert(1)"));
    await expect.poll(async () => (await drawn(root)).rootId).toBe("javascript:alert(1)");
    await expect(link).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { embed: { instance(id: string): { explore(iri: string): boolean } } }).embed.instance("start").explore("urn:isbn:0451450523"));
    await expect.poll(async () => (await drawn(root)).rootId).toBe("urn:isbn:0451450523");
    await expect(link).toHaveCount(0);

    // All: select a card with a real mouse click.
    await root.locator(".ov-btn-all").click();
    await page.mouse.click(...(await visibleCenter(root, "https://example.org/blog/owl-intro")));
    await expect(link).toHaveAttribute("href", "https://example.org/blog/owl-intro");
  });

  test("never shows in the schema view", async ({ page }) => {
    await open(page);
    const root = viewer(page, "schema-first");
    // The schema layout may still be animating: click again until the card is hit.
    await expect(async () => {
      await page.mouse.click(...(await visibleCenter(root, `${KG}Person`)));
      await expect(root.locator(".ov-inspector h3")).toContainText("Person", { timeout: 500 });
    }).toPass();
    await expect(root.locator(".ov-iri-link")).toHaveCount(0);
    await root.locator(".ov-btn-triples").click();
    await expect.poll(async () => (await drawn(root)).rootId).toBe(`${KG}alice`);
    await expect(root.locator(".ov-iri-link")).toHaveAttribute("href", `${KG}alice`);
  });

  test("is off by default", async ({ page }) => {
    await open(page);
    const root = viewer(page, "missing");
    await page.evaluate(() => (window as unknown as { embed: { instance(id: string): { explore(iri: string): boolean } } }).embed.instance("missing").explore("https://example.org/kg#a"));
    await expect.poll(async () => (await drawn(root)).rootId).toBe(`${KG}a`);
    await expect(root.locator(".ov-inspector .ov-exploration-title")).toHaveText("a");
    await expect(root.locator(".ov-iri-link")).toHaveCount(0);
  });
});

test.describe("explore() while exploring", () => {
  function modelPositions(root: Locator): Promise<Record<string, { x: number; y: number }>> {
    return root.locator(".ov-graph").evaluate((element) => {
      const cy = Reflect.get(element, "_cyreg").cy;
      return Object.fromEntries(cy.nodes().map((n: { id(): string; position(): { x: number; y: number } }) => [n.id(), { ...n.position() }]));
    });
  }

  test("keeps the cards the new root shares with the drawing where they were", async ({ page }) => {
    await open(page);
    const root = viewer(page, "start");
    await expect.poll(async () => (await drawn(root)).rootId).toBe(ARTICLE);
    const before = await modelPositions(root);
    expect(await page.evaluate((iri) => (window as unknown as { embed: { instance(id: string): { explore(iri: string): boolean } } }).embed.instance("start").explore(iri), `${KG}owl`)).toBe(true);
    await expect.poll(async () => (await drawn(root)).rootId).toBe(`${KG}owl`);
    await expect.poll(async () => (await drawn(root)).ids).toContain("https://example.org/blog/owl-intro");
    const after = await modelPositions(root);
    for (const id of [ARTICLE, `${KG}owl`]) {
      expect(after[id].x).toBeCloseTo(before[id].x, 3);
      expect(after[id].y).toBeCloseTo(before[id].y, 3);
    }
  });

  test("from the start list, Back returns to the start list", async ({ page }) => {
    await open(page);
    const root = viewer(page, "missing");
    await expect(root.locator(".ov-exploration-start")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { embed: { instance(id: string): { explore(iri: string): boolean } } }).embed.instance("missing").explore("https://example.org/kg#a"))).toBe(true);
    await expect(root.locator(".ov-exploration-start")).toBeHidden();
    await root.locator(".ov-btn-back").click();
    await expect(root.locator(".ov-exploration-start")).toBeVisible();
  });
});
