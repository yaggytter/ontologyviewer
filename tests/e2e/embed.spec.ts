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
