# Edge Commerce documentation

Source for the public Edge Commerce documentation at [docs.adobecommerce.live](https://docs.adobecommerce.live/): developer guides, the API reference, and the site that serves them.

Guides are written in Markdown in this repository. Merging to `main` publishes them. There is no separate release step.

## How publishing works

```mermaid
flowchart TD
    author["Edit docs/*.md"] --> pr["Pull request"]
    api["API schema or route change<br/>merged in helix-commerce-api"] --> sync["Sync docs workflow"]
    sync -->|"auto/api-docs-sync"| pr
    pr -->|"Review and merge"| main["main"]

    main -->|"docs/** or scripts/docs/** changed"| publish
    main -->|"Every push"| codesync["AEM Code Sync"]

    subgraph publish["Publish docs workflow"]
        direction LR
        build["Convert Markdown<br/>to HTML"] --> upload["Upload<br/>source"] --> preview["Update<br/>preview"] --> live["Publish<br/>live"]
    end

    publish -->|"Guides and diagrams"| site["docs.adobecommerce.live"]
    codesync -->|"API reference, navigation, site code"| site
```

A merge can reach the site in two ways, depending on what changed:

| What changed | Delivered by | Visible on a branch URL before merge |
|---|---|---|
| Guides (`docs/*.md`) and diagrams (`docs/diagrams/`) | [Publish docs](.github/workflows/publish-docs.yaml) workflow, in about 3 to 4 minutes | No |
| API reference (`api/`) | AEM Code Sync, on push | Yes |
| Side navigation (`docs/nav.html`) | AEM Code Sync, on push | Yes |
| Site code (`blocks/`, `scripts/`, `styles/`) | AEM Code Sync, on push | Yes |

### The Publish docs workflow

[`publish-docs.yaml`](.github/workflows/publish-docs.yaml) runs when a push to `main` changes `docs/**`, `scripts/docs/**`, or the workflow file. It can also be started by hand. It does the following:

1. Converts every `docs/*.md` file to HTML in `.da/`, which is build output and is not committed.
2. Checks that each diagram matches its source file, and stops before uploading anything if one doesn't.
3. Uploads, previews, and publishes the diagrams, then does the same for each page.

Every run republishes all pages, not only the ones that changed. Runs never overlap.

### API reference and schema tables

These are generated in `helix-commerce-api`. When its schemas or route descriptors change on `main`, its Sync docs workflow opens or updates a pull request here from the `auto/api-docs-sync` branch. Review and merge it like any other.

Don't edit these by hand, because the next sync overwrites them:

- Everything in `api/`
- The sections between `<!-- GENERATED: ... -->` markers in `docs/schema-reference.md`

## Change a guide

1. Create a branch and edit the Markdown file in `docs/`. Follow the [writing guidelines](CLAUDE.md).
2. Run the [checks](#run-the-checks).
3. Open a pull request against `main`. Review the Markdown there and wait for the checks to pass.
4. Merge, then confirm that the Publish docs run succeeded and the page is correct on the live site.

Branch URLs look like `https://{branch}--edge-commerce-docs--aemsites.aem.page/`, with any `/` in the branch name replaced by `-`. They show your site code and API reference changes, but guides always show the content already published from `main`.

### Add a page

Create the file directly in `docs/`. Files in subfolders are not published. Start it with frontmatter:

```yaml
---
title: "Page title"
description: "One sentence that says what the page covers."
tags: "first tag, second tag"
daPath: "/section/page-name"
---
```

`daPath` sets the page's URL. Without it, the URL is the file name. Then add a link to [`docs/nav.html`](docs/nav.html) so readers can find the page.

### Remove or move a page

Deleting a file or changing its `daPath` does not take the old page down. The workflow only adds and updates pages, so the old URL stays live until someone unpublishes it.

## Run the checks

The [Checks](.github/workflows/checks.yaml) workflow runs these on every pull request. To run them yourself, you need Node.js 22 or later:

```bash
npm ci
npm run lint
npm run test:docs                            # Markdown conversion, diagrams, and publishing
npm run docs:da:push -- --publish --dry-run  # Builds every page to .da/ and lists what would be sent
npm test                                     # Site code, requires Chrome
```

To work on site code, install the [AEM CLI](https://www.npmjs.com/package/@adobe/aem-cli) and run `aem up`. It serves your local code at `http://localhost:3000` with the published guides.

## When publishing fails

Uploads happen one at a time and stop at the first error, so a failed run can leave some pages updated and others not. Rerunning is safe:

```bash
gh workflow run publish-docs.yaml
```

To see what a publish would send, without a key and without changing anything:

```bash
npm run docs:da:push -- --publish --dry-run
```

To publish from your machine, put `HLX_ADMIN_API_KEY` in `.env.local` and run the same command without `--dry-run`. This replaces the live guides with whatever is in your checkout, so use an up-to-date `main`. Don't put the key in `.env`, because `aem up` won't start with it there.

See the [publishing reference](scripts/docs/README.md) for how to create a key and how Markdown is converted.

## License

[Apache License 2.0](LICENSE)
