const status = document.querySelector("[data-example-status]");
const controls = [...document.querySelectorAll("[data-explore]")];

function showError(message) {
  if (!status) return;
  status.hidden = false;
  status.classList.add("example-error");
  status.setAttribute("role", "alert");
  status.textContent = message;
}

if (location.protocol === "file:") {
  showError("This example must be served over HTTP. Run \"npm run examples\" and open the displayed URL.");
} else {
  try {
    const { default: ontologyviewer } = await import("../dist/ontologyviewer.esm.mjs");
    const manager = ontologyviewer.initialize({ startOnLoad: true });
    await manager.ready;
    const instance = ontologyviewer.getInstance(document.querySelector("#reading-list"));
    if (!instance) throw new Error("The reading list viewer did not start.");
    for (const control of controls) {
      control.disabled = false;
      control.addEventListener("click", () => {
        if (!instance.explore(control.dataset.explore)) showError(`The document has no element ${control.dataset.explore}.`);
      });
    }
    if (status) status.hidden = true;
    document.documentElement.dataset.exampleReady = "true";
  } catch (error) {
    showError(`Unable to start the viewer: ${error instanceof Error ? error.message : String(error)} Run "npm run examples" and make sure "npm run build" succeeds.`);
    console.error("Ontology Viewer example failed to start", error);
  }
}
