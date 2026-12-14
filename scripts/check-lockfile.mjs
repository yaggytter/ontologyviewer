// Every package in package-lock.json must resolve from the public npm
// registry. A maintainer who installs through a registry proxy (for example a
// security proxy set in ~/.npmrc) otherwise commits the proxy's URLs, which
// CI, Dependabot and other contributors cannot rely on. npm's default
// `replace-registry-host=npmjs` still routes registry.npmjs.org URLs through a
// configured proxy, so rewriting them loses nothing locally.
//
//   node scripts/check-lockfile.mjs          fail on foreign URLs
//   node scripts/check-lockfile.mjs --fix    rewrite them to registry.npmjs.org
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REGISTRY = "https://registry.npmjs.org/";
const path = join(dirname(fileURLToPath(import.meta.url)), "..", "package-lock.json");
const lock = JSON.parse(readFileSync(path, "utf8"));
const fix = process.argv.includes("--fix");

const foreign = [];
const packages = Object.fromEntries(
  Object.entries(lock.packages ?? {}).map(([name, entry]) => {
    const resolved = entry.resolved;
    if (typeof resolved !== "string" || resolved.startsWith(REGISTRY) || !/^https?:/.test(resolved)) return [name, entry];
    const tarball = resolved.match(/^https?:\/\/[^/]+\/(.+\/-\/[^/]+\.tgz)$/)?.[1];
    foreign.push({ name, resolved, rewritable: Boolean(tarball) });
    return [name, tarball ? { ...entry, resolved: REGISTRY + tarball } : entry];
  }),
);

if (foreign.length === 0) {
  console.info("Lockfile check passed: every package resolves from registry.npmjs.org.");
} else if (fix && foreign.every((entry) => entry.rewritable)) {
  writeFileSync(path, `${JSON.stringify({ ...lock, packages }, null, 2)}\n`);
  console.info(`Rewrote ${foreign.length} resolved URLs to ${REGISTRY}.`);
} else {
  for (const entry of foreign.slice(0, 10)) console.error(`${entry.name}: ${entry.resolved}`);
  console.error(`${foreign.length} packages do not resolve from ${REGISTRY}. Run: node scripts/check-lockfile.mjs --fix`);
  process.exitCode = 1;
}
