# Documentation generation and DA publishing

The public documentation source lives as Markdown in `/docs`. The DA publishing pipeline converts those Markdown files into DA-compatible HTML body fragments and can upload them to Adobe Document Authoring (DA).

## Schema reference (generated in helix-commerce-api)

The Product Bus schema tables in `docs/schema-reference.md` (between the
`<!-- GENERATED: ... -->` markers) are generated from the API's runtime schemas
in the **`helix-commerce-api`** repo (`npm run docs:schema` there) and synced
here via PR. Don't hand-edit those regions or regenerate them from this repo;
the surrounding narrative is human-authored.

## Build DA HTML

```bash
npm run docs:da:build
```

This writes reviewable generated HTML into:

```text
.da/**/*.html                   # one file per page, at its daPath
.da/docs/diagrams/*             # diagram images and their source files
.da/fragments/nav/header.html
.da/manifest.json
```

The generated HTML follows the DA/Edge Delivery Services content contract:

- body fragment only: `<body>`, `<header>`, `<main>`, `<footer>`
- one section wrapper: `<main><div>...</div></main>`
- no `<!DOCTYPE>`, `<html>`, `<head>`, `<script>`, or inline styles
- metadata emitted as a canonical `<div class="metadata">` block
- supported Markdown block tables, such as `Pagination (Contained)`, converted to canonical div-form EDS blocks
- fenced Markdown code blocks converted to the canonical `code` block used by the docs template

## Publish to the source bus (Helix 6)

Content, preview, and publish all go through the unified Helix 6 admin API at `api.aem.live`, authenticated with a **Helix admin API key** (sent as `x-auth-token`).

### Get a Helix admin API key

Create a key with the `publish` role for this site:

```bash
curl -X POST "https://admin.hlx.page/config/aemsites/sites/edge-commerce-docs/apiKeys.json" \
  -H "x-auth-token: {an admin token}" \
  -H "content-type: application/json" \
  -d '{ "description": "docs publish", "roles": ["publish"] }'
```

Copy the returned `value` (a JWT). Helix 6 only honors keys listed in `access.admin.apiKeyId`, so also add the key's `jti` there (the managed `apiKeys.json` auto-enable is not read by Helix 6 yet — fetch the current config, merge, then write it back):

```bash
curl -X POST "https://admin.hlx.page/config/aemsites/sites/edge-commerce-docs.json" \
  -H "x-auth-token: {an admin token}" \
  -H "content-type: application/json" \
  -d '{ "access": { "admin": { "apiKeyId": ["{jti}"] } } }'
```

### Store the key

Put it in a gitignored `.env.local` at the repo root; the push script loads it automatically:

```bash
echo 'HLX_ADMIN_API_KEY=your-key' >> .env.local
```

Don't put it in `.env`. The AEM CLI reads that file and `aem up` won't start when it contains an `HLX_` variable.

In CI, provide it as the `HLX_ADMIN_API_KEY` secret.

### Run the push

```bash
npm run docs:da:push -- --publish --dry-run # build + list the requests, send nothing
npm run docs:da:push -- --publish           # build + upload source + preview + go live
```

`--publish` is required, and `--no-preview` can't be used. Pages link to the live diagram URLs, so the script stops before uploading anything unless it can publish the diagrams first.

### Continuous publishing (CI)

Merges to `main` that touch `docs/**` or `scripts/docs/**` trigger
`.github/workflows/publish-docs.yaml`, which runs `docs:da:push --publish`
(build + source PUT + preview + live). It authenticates with the
`HLX_ADMIN_API_KEY` repo secret (a publish-role Helix admin API key whose
`jti` is allow-listed in `access.admin.apiKeyId`). API reference HTML and
`nav.html` are code-bus assets and ship via the normal EDS code sync, so they
are not part of this workflow.

`docs:da:push` runs `docs:da:build`, then handles the diagrams followed by the pages. For each one it PUTs the file (raw body) to `api.aem.live/aemsites/sites/edge-commerce-docs/source/...`, then triggers preview and publish.

Set `HELIX_API_HOST` to use a different API host (default `https://api.aem.live`). The script also reads `DA_ORG` and `DA_SITE`, but it refuses to push diagrams to any site other than `aemsites/edge-commerce-docs`.

## Path mapping

Each Markdown file uses its frontmatter `daPath` when present, and its file name otherwise. For example, `docs/payments-paypal.md` has:

```yaml
daPath: "/checkout/payments/paypal"
```

which becomes:

```text
DA source path: checkout/payments/paypal.html
preview path: checkout/payments/paypal
```

The home page, `docs/index.md`, has `daPath: "/"` and maps to:

```text
DA source path: index.html
preview path: (empty, the site root)
```
