# Publishing `ontologyviewer`

## Prerequisites

- The standalone repository is public so npm can attach provenance.
- `package.json.repository.url` exactly matches that public GitHub repository, with no `directory` field: this package is the repository root.
- Maintainers use npm 2FA. Release CI uses a GitHub-hosted runner and Node 26, whose bundled npm (11.21) is newer than the 11.5.1 Trusted Publishing needs.
- Recheck `npm view ontologyviewer`; the name was unregistered when this project was planned, but availability can change.

## Bootstrap release

Trusted Publisher settings are attached to an existing npm package. For the first release:

```bash
npm ci
npx playwright install chromium firefox webkit
npm run verify:full
npm pack --dry-run
npm login
npm publish --access public
```

Complete npm's interactive 2FA. Never put a personal/automation token in the repository or workflow.

## Configure Trusted Publishing

On npmjs.com, open the package's **Trusted Publisher** settings and authorize:

- Provider: GitHub Actions
- GitHub owner/repository: the final public standalone repository
- Workflow filename: `release.yml`

  npm Trusted Publishing matches the workflow **filename** when authorizing a
  publish. Renaming the file breaks releases until the Trusted Publisher
  configuration on npm is updated to match. (Releases before 0.3.0 were
  published by hand; the earlier `webplugin-publish.yml` never ran.)
- Environment: `npm-publish`
- Allowed action: `npm publish` (or stage-only if using npm staged publishing)

On GitHub, create the `npm-publish` environment (**Settings → Environments**) before the first tagged release, add yourself as a required reviewer, and limit its deployment tags to `v*`. Without it, the first run creates the environment unprotected. Also protect `v*` tags with a tag ruleset. After OIDC succeeds, configure npm publishing access to require 2FA and disallow traditional tokens.

## Release

1. Update CHANGELOG and version without creating an automatic tag. Pick the
   bump that matches the change: `patch` for fixes, `minor` for new features or
   for a behavioral default that embedders may need to opt out of, `major` once
   the package is past 1.0 and the change breaks a documented contract.
   ```bash
   npm version minor --no-git-tag-version
   ```
   Give the new version its own `## [x.y.z] — YYYY-MM-DD` heading in
   CHANGELOG.md and a matching `[x.y.z]: .../releases/tag/vx.y.z` link, then
   bump every pinned version in README.md, README.ja.md, and
   docs/GETTING_STARTED.md so the install and CDN instructions do not point at
   the previous release.
2. Run `npm ci && npm run verify:full && npm pack --dry-run`.
3. Commit and merge the release change.
4. Create and push an exact version tag:
   ```bash
   git tag v0.3.0
   git push origin v0.3.0
   ```
5. `release.yml` then:
   - checks that the tag is `v${package.version}`, runs `npm audit` (dev tools included), `npm run verify` and the three-browser E2E suite;
   - packs the tarball once, writes `SHA256SUMS`, and attaches both to a **draft** GitHub Release;
   - waits for a reviewer to approve the `npm-publish` environment, checks the checksum, and publishes that same tarball with an OIDC token only that job can request. Trusted Publishing adds provenance automatically. A rerun skips a version that is already on npm, and waits out npm's "previously staged" state.
6. After `npm view ontologyviewer@x.y.z version` shows the new version, edit and publish the draft GitHub Release.

The workflow intentionally contains no `NODE_AUTH_TOKEN` or npm secret.

## Verify npm and jsDelivr

```bash
npm view ontologyviewer@0.3.0 version dist.integrity repository
npm pack ontologyviewer@0.3.0 --dry-run
```

Then test:

```text
https://cdn.jsdelivr.net/npm/ontologyviewer@0.3.0/dist/ontologyviewer.esm.min.mjs
https://cdn.jsdelivr.net/npm/ontologyviewer@0.3.0/dist/ontologyviewer.css
```

Use an exact version in release validation. CDN propagation can take a short time.

## Recovery

Published versions are immutable. Do not reuse a version or silently replace files. If a release is bad, deprecate it with a clear message, publish a corrected patch, and document the incident. Use `npm unpublish` only when npm policy and a severe security incident require it.
