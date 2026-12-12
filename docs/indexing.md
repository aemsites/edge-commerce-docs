---
editorial:
  audience: "Developers and site implementers configuring product indexes, sitemaps, and merchant feeds"
  type: "how-to"
  goal: "Configure the product indexer, create a path-based index, and confirm that products appear in the index, sitemap, and merchant feed"
  prerequisites: "Products already ingested, an admin token with config:write permission, and a token that can create indexes"
  success: "The reader fetches index.json, sitemap.xml, and merchant-center-feed.xml for the index path and finds the expected products and mapped fields"
title: "Product Indexing Guide"
description: "Configure product indexes, merchant feeds, and sitemap outputs."
tags: "gtin, index performance, reindexing, offset pagination, property path mapping, google merchant center, tagged indexes, index tags, reserved fields"
daPath: "/indexing"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "70951d6"
  helix-mixer:
    version: "v1.6.1"
    lastReviewedCommit: "b8acff4"
    lastContentCommit: "b8acff4"
  helix-product-pipeline:
    version: "v2.9.1"
    lastReviewedCommit: "893adf9"
    lastContentCommit: "b62c64b"
  helix-product-indexer:
    version: "v2.0.1"
    lastReviewedCommit: "7f3fc84"
    lastContentCommit: "16606bf"
  helix-product-indexer-pump:
    version: "v2.0.1"
    lastReviewedCommit: "b745180"
    lastContentCommit: "b745180"
  helix-product-shared:
    version: "v1.7.0"
    lastReviewedCommit: "afa6c86"
    lastContentCommit: "afa6c86"
  helix-product-image-collector:
    version: "v2.0.1"
    lastReviewedCommit: "853fc30"
    lastContentCommit: "853fc30"
migration:
  from: "helix-commerce-documentation/documentation/indexing.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Product Indexing Guide

## Introduction

The Product Indexer asynchronously maintains two indexes from your Product Bus data:

- A configurable product index for frontend search, filtering, and catalog display.
- A Google Shopping-compatible merchant feed for product advertising.

Products must match a registered index to be indexed. Product updates are saved before indexing finishes, so verify the index outputs separately from the product write.

## Getting started with indexing

Before you begin:

- [Ingest your products](/data-ingestion).
- Obtain an admin token with `config:write` permission for the site, which is needed to update its public configuration. See [Update network configuration via API](/network#update-network-configuration-via-api) for the same endpoint.
- Obtain a bearer token with `index:write` permission for the organization and site to create an index.
- Configure [URL routing](/network) so index, sitemap, and feed URLs reach the product pipeline.

### Step 1: Configure the product indexer

Add `productIndexerConfig` to your site's public configuration to select the product properties to index. A `POST` replaces the whole `public` configuration, so save the current configuration, add the new key, and send the complete object. This example uses `jq` to add the key and keeps `public.json` as a backup:

```bash
# Save the current public configuration
curl -f "https://api.aem.live/{org}/sites/{site}/config/public.json" \
  -H "authorization: token {your-admin-token}" \
  -o public.json

# Add productIndexerConfig
jq '.productIndexerConfig = {
  "properties": {
    "name": "title",
    "path": "path",
    "price.final": "price",
    "brand": "brand",
    "images[0].url": "image"
  }
}' public.json > public-updated.json

# Send the complete configuration
curl -X POST "https://api.aem.live/{org}/sites/{site}/config/public.json" \
  -H "authorization: token {your-admin-token}" \
  -H "Content-Type: application/json" \
  --data @public-updated.json
```

Each mapping pairs a source field from [`ProductBusEntry`](/schema-reference#productbusentry) on the left with an index field name on the right. For example, `"price.final": "price"` stores the product's final price as `price`. Select the additional fields your frontend needs; `sku` and `url` are included automatically. See [Automatic and reserved fields](#automatic-and-reserved-fields) for mapping restrictions. Without `productIndexerConfig`, index entries contain only the automatic fields: `sku`, `url`, and `lastModified`. The merchant feed does not use this mapping.

### Step 2: Create an index

Create a path-based index at the path where you want products indexed:

```bash
curl -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/index/us/en/index.json"
```

Alternatively, send an optional `tag` in the request body to create a tagged index. This requires the site's `tagIndexSplitting` experimental flag. For tag rules and a worked example, see Create and populate a tagged index below; Step 3 explains how new indexes are populated.

### Step 3: Verify indexing

Product indices update asynchronously. Indexing runs continuously, and new and updated products usually appear in the index, sitemap, and merchant feed within about 10 minutes. When you create a path-based index, any existing products under that path are automatically queued for indexing, so you don't need to re-save them. Tagged indices are not backfilled; existing products join them on a subsequent changed or `forceUpdate` write.

Open the outputs for your index path:

```text
https://main--{site}--{org}.aem.network/us/en/index.json
https://main--{site}--{org}.aem.network/us/en/sitemap.xml
https://main--{site}--{org}.aem.network/us/en/merchant-center-feed.xml
```

Check for:

- The expected SKU and mapped fields in `index.json`.
- The product's canonical URL, or the URL built from its mapped `path`, in `sitemap.xml`.
- The product's SKU in the merchant feed's `id` field.

If a product is missing, check its matching index, `metadata.robots`, and the [index size limits](#index-size-limits). A sitemap entry needs a `url` or mapped `path`; a merchant feed entry needs a supported `availability` value. After changing the property mapping, write affected products with `forceUpdate` to refresh their index entries: unchanged writes do not queue indexing.

## Deleting an index

Deleting an index removes it from the registry before removing its stored index data and associated merchant feed. This order prevents pending indexing jobs from recreating it.

If the registry update fails, deletion returns `502` and the index is not deleted. After unregistration, data and feed cleanup is best-effort; you can safely retry the delete operation if cleanup fails.

Products in a deleted tagged index are not moved automatically. They rejoin an applicable index on their next changed or `forceUpdate` write.

## How products are matched to an index

| Diagram |
| --- |
| ![A product add or update checks whether indexTags match registered tagged indexes. If yes, every matching tagged index is selected and no path-based index is selected. Otherwise, the closest registered path-based index is selected by walking from the product directory toward the root. If none exists, the product is not indexed. Target selection does not bypass output filters or size limits. Tagged index creation requires the experimental flag and Adobe direction.](/docs/diagrams/product-index-selection-light-1155c8bc76b70cbf8adf46345bd49963eb6788191ff0cab21b5241ef326156be.jpg) |
| ![A product add or update checks whether indexTags match registered tagged indexes. If yes, every matching tagged index is selected and no path-based index is selected. Otherwise, the closest registered path-based index is selected by walking from the product directory toward the root. If none exists, the product is not indexed. Target selection does not bypass output filters or size limits. Tagged index creation requires the experimental flag and Adobe direction.](/docs/diagrams/product-index-selection-dark-cc9a6816de107672bafbe06189d61f2450eb66d42472645ecf3bcd446c13e6fd.jpg) |

A site can have indexes at multiple paths, with or without tags (see [Step 2](#step-2-create-an-index)). On a product add or update, the indexer selects targets in this order:

1. Add the product to every tagged index whose tag appears in its `indexTags`.
2. If no listed tag matches a tagged index, use the closest path-based index: start at the product's location and move toward the site root, stopping at the first path-based index.

A product therefore belongs to multiple matching tagged indexes or, when none match, one path-based index.

For a product at `/us/en/products/shoes/running-shoe`:

- If it has the tag `sale` and an index with that tag exists, it joins that tagged index.
- Without a matching tagged index, if path-based indexes exist at `/us/en/` and `/us/en/products/`, it joins the closer `/us/en/products/` index.
- Without a matching tagged index, if the only path-based index is `/us/en/`, it joins that index.
- Without either kind of match, the product is **not indexed**. Its updates are ignored until a matching index is created or the product is updated with a matching tag.

### Choosing an index strategy

Use path-based indexes when stable URL subpaths provide useful partitions, such as locale, market, or category. Keep each partition within the [product index size limits](/limits#product-index-size); split further at deeper paths if needed.

Use tagged indexes when products need grouping independently of URL paths, including large catalogs without a suitable path hierarchy. Choose one tag per group and include it in each assigned product's `indexTags`. Values such as `catalog-a` are examples, not reserved names.

Because a product joins every matching tagged index, assign one matching tag per product when groups must be mutually exclusive. A storefront needing a combined catalog view must retrieve and combine the relevant indexes.

### Create and populate a tagged index

Tagged indexes require the `tagIndexSplitting` experimental flag. Use this flag only when directed by the Adobe team; see [Experimental flags](/configuration/site#experimental-flags) for configuration details.

Tags are normalized before validation: whitespace is trimmed, letters are lowercased, and duplicates are removed. A tag must start with a letter or digit and contain only lowercase letters, digits, hyphens, underscores, or colons, up to 64 characters. Each tag can belong to only one index per site, and the root index cannot be tagged. Products can have up to six index tags.

Create a tagged index at a non-root path by sending its tag in the request body:

```bash
curl -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{ "tag": "catalog-a" }' \
  "https://api.adobecommerce.live/{org}/sites/{site}/index/us/en/catalog-a/index.json"
```

Include the same tag in the product's `indexTags` when creating or updating it:

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog/us/en/products/blender-pro-500.json" \
  -X PUT \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "sku": "sku-123",
    "path": "/us/en/products/blender-pro-500",
    "name": "Blender Pro 500",
    "indexTags": ["catalog-a"]
  }'
```

`PUT` replaces the product record: include every existing field you want to retain. See [Create or update a product](/api-reference#create-or-update-a-product). A tagged index starts empty and receives matching products only on changed or `forceUpdate` writes. To populate it with existing products, write them again with `?forceUpdate=true` and the appropriate `indexTags`.

### Indexes and sitemaps

Each index generates the `sitemap.xml` at the same path. Its [50,000-product maximum](/limits#product-index-size) keeps the sitemap within the search-engine limit of 50,000 URLs per file. Products whose `metadata.robots` contains `noindex` are excluded from both the sitemap and the default index view.

### Index size limits

Each index holds up to 50,000 products and 48 MB of product data, and its merchant feed has a separate 48 MB limit. See [Product index size](/limits#product-index-size) for the limits and planning guidance.

Stored data size grows with:

- Mapped properties: each property in `productIndexerConfig` is stored for every product and variant.
- Variants: these are stored with their parent in both the index and merchant feed.
- Long text values, such as descriptions.

The index stores your mapped properties; the merchant feed stores the fixed fields listed in [Merchant feed configuration](#merchant-feed-configuration). A variant without its own description or images repeats the parent's in the feed. These differences determine which reaches its size limit first.

When an index or feed reaches a limit:

- New products are not added to that full output. The product write can still succeed, and admission is checked separately for the index and feed. A product may appear in the index and sitemap but not the feed, or in the feed but not the index and sitemap.
- Deletions and updates that do not increase stored data size continue. A growing update can be skipped if it would exceed the load ceiling, even for an already-indexed product.
- Skipped products are not added automatically when space becomes available. They need a changed write or a write with `forceUpdate`.

To check row count, request one row with all products included and read `total`. It counts each product and variant, not stored data size or the product-only count used for the 50,000-product limit:

```bash
curl "https://www.example.com/us/en/index.json?include=all&limit=1"
```

If an index approaches its limits, split it into smaller path-based or tagged indexes (see [Choosing an index strategy](#choosing-an-index-strategy)), or remove unneeded properties from `productIndexerConfig`.

## Product indexing configuration

Use the following mappings and access patterns to configure product indexes for your frontend and understand the automatically generated Google Shopping feed.

### Index configuration

Set `productIndexerConfig.properties` in your AEM Live site's `public` configuration:

```json
{
  "public": {
    "productIndexerConfig": {
      "properties": {
        "name": "title",
        "price.final": "price",
        "brand": "brand",
        "availability": "inStock"
      }
    }
  }
}
```

Mappings copy values without changing their meaning or type. For example, `"availability": "inStock"` produces a string such as `"InStock"`, not a boolean.

#### Property path syntax

Use these expressions to extract source values.

Simple properties:
```json
{
  "name": "productName",
  "brand": "brandName",
  "mpn": "partNumber"
}
```

Nested properties (dot notation):
```json
{
  "price.final": "salePrice",
  "price.regular": "regularPrice",
  "price.currency": "currency"
}
```

Array indexing:
```json
{
  "images[0].url": "primaryImage",
  "images[1].url": "secondaryImage"
}
```

Array wildcards (comma-delimited output):
```json
{
  "categories[*].name": "categories",
  "images[*].url": "allImages"
}
```
Output example: `"categories": "Electronics,Computers,Laptops"`

Metadata properties:
```json
{
  "metadata.color": "color",
  "metadata.size": "size",
  "metadata.material": "material"
}
```

### Automatic and reserved fields

The indexer adds these fields to every entry:

| Field | Value |
|---|---|
| `sku` | The product's `sku`. A mapping with `sku` as its source is ignored. |
| `url` | The product's canonical `url`, when it has one. |
| `lastModified` | The time the entry was added or its indexed values last changed. Writes that don't change any indexed value leave it unchanged. |

Mapping restrictions and sitemap requirements:

- Mapping another property to `url` replaces the canonical URL. Don't map `path` to `url`: that substitutes a relative product path. Use `"path": "path"` instead.
- Sitemaps use `url` first, falling back to a full URL built from `path`. Include `"path": "path"` so products without `url` can appear. See [URL field and sitemap generation](/schema-reference#url-field-and-sitemap-generation).
- Mapping to `lastModified` has no effect because the indexer sets it after applying mappings.
- `variants` is reserved and cannot be mapped as a scalar property. Variants are indexed automatically under `variants`, keyed by variant SKU. Each has its own `sku` and `url` and, by default, uses the product's mappings.

### Prices in index responses

The stored index contains prices from indexing time. Before serving an index response, the pipeline fetches and applies active catalog price rules. The returned `price` values may therefore be lower than the stored values. See [Catalog price rules](/rendering-guide#catalog-price-rules) in the Rendering Guide.

### Configuration best practices

Index only properties your frontend uses. Smaller indexes load faster, reduce bandwidth, and stay further from size limits. Common fields include name, price, SKU, availability, and primary image. Plan for:

- Search: name, brand, and categories.
- Filtering: price, color, size, and availability.
- Results: image, price, and name.

Choose descriptive field names and use camelCase or snake_case consistently, such as `"name": "productTitle"` and `"mpn": "partNumber"`.

#### Full configuration example

```json
{
  "public": {
    "productIndexerConfig": {
      "properties": {
        "name": "title",
        "path": "path",
        "price.final": "price",
        "price.currency": "currency",
        "availability": "inStock",
        "brand": "brand",
        "images[0].url": "image",
        "categories[*].name": "categories",
        "metadata.color": "color",
        "metadata.size": "size",
        "metaDescription": "description"
      }
    }
  }
}
```

### Merchant feed configuration

The Merchant Feed is generated automatically without configuration. It extracts the following Google Merchant Center fields from each product:

| Feed field | Source |
|---|---|
| `id` | `sku` |
| `title` | `name` |
| `description` | First non-empty value of `metaDescription` or `description` (HTML stripped). Variants fall back to the parent's values |
| `link` | `url` |
| `image_link` | `images[0].url`. Variants without images use the parent's images |
| `additional_image_link` | `images[1]` through `images[10]`, one element per image |
| `price` | `price.regular` + `price.currency` when `price.regular` is greater than `price.final`, otherwise `price.final` + `price.currency` (e.g., `"29.99 USD"`) |
| `sale_price` | `price.final` + `price.currency` when `price.regular` is greater than `price.final` |
| `availability` | `availability` (mapped: `InStock`→`in_stock`, `OutOfStock`→`out_of_stock`, `PreOrder`→`preorder`, `BackOrder`→`backorder`) |
| `availability_date` | `availabilityDate`. Variants fall back to the parent's value |
| `condition` | `itemCondition` (mapped: `NewCondition`→`new`, `RefurbishedCondition`→`refurbished`, `UsedCondition`→`used`; defaults to `new`) |
| `brand` | `brand`. Variants fall back to the parent's value |
| `gtin` | `gtin` |
| `mpn` | `mpn`, falling back to `custom.mpn` |
| `identifier_exists` | `no` when `gtin`, `mpn`, and `brand` are all missing; otherwise omitted |
| `product_type` | `productType`, falling back to the parent's value, then `custom.productType` |
| `google_product_category` | `googleProductCategory`, falling back to the parent's value, then `custom.googleProductCategory` |
| `color` | `value` of the variant option whose `id` is `color` |
| `size` | `value` of the variant option whose `id` is `size` |
| `is_bundle` | `yes` when `bundleItems` is non-empty; otherwise omitted |
| `adult` | Derived from `adultOnly` boolean field (`yes` / `no`) |
| `shipping` | `shipping` field, falling back to `custom.shipping`. Expected shape: `{ country, service, price }` |
| `item_group_id` | Set to the parent product's `sku` for variant entries, linking variants in Google Merchant Center |

When a product has variants, each variant produces its own feed entry with its own `item_group_id` pointing to the parent. When an active catalog price rule lowers a price, the served feed also includes `sale_price` and `sale_price_effective_date`; see [Catalog price rules](/rendering-guide#catalog-price-rules).

Products and variants without a supported `availability` value (`InStock`, `OutOfStock`, `PreOrder`, or `BackOrder`) are not included in the merchant feed.

Products are automatically excluded from the merchant feed if they have `filters.noindex` set to `true`. The indexer sets this flag when a product's `metadata.robots` field contains `"noindex"`.

### Index access patterns

Index endpoints:
```bash
# Returns only indexable products (excludes products with filters.noindex)
curl "https://www.example.com/us/en/index.json"

# Include all products (including noindex products) — both forms are equivalent
curl "https://www.example.com/us/en/index.json?include=all"
curl "https://www.example.com/us/en/index.json?sheet=all"

# Include noindex products alongside the normally visible products
curl "https://www.example.com/us/en/index.json?include=noindex"
```

#### Pagination

Use `limit` and `offset` to paginate by rows. Each product and each variant occupies one row.

```bash
# First 50 rows
curl "https://www.example.com/us/en/index.json?limit=50&offset=0"

# Next 50 rows
curl "https://www.example.com/us/en/index.json?limit=50&offset=50"
```

Products are sorted by stored product-path keys, not SKU, with each product followed by its variant rows. A page can split a product from its variants. Ordering is deterministic for an unchanged index, but changes between requests can shift page boundaries.

With either pagination parameter present, the default limit is 1000; without either, all matching rows are returned. Non-negative limits and offsets are accepted. Invalid or negative values use the defaults. The response's `limit` reports rows actually returned, which may be fewer than requested.

For example, a two-row page can have this response:

```json
{
  ":type": "sheet",
  "total": 250,
  "offset": 0,
  "limit": 2,
  "columns": ["sku", "url", "title", "price", "lastModified"],
  "data": [
    {
      "sku": "sku-123",
      "url": "https://www.example.com/us/en/products/blender-pro-500",
      "title": "Blender Pro 500",
      "price": "29.99",
      "lastModified": "2026-06-15T12:00:00.000Z"
    },
    {
      "sku": "sku-456",
      "url": "https://www.example.com/us/en/products/coffee-maker",
      "title": "Coffee Maker",
      "price": "49.99",
      "lastModified": "2026-06-15T12:00:00.000Z"
    }
  ]
}
```

| Field | Description |
|-------|-------------|
| `total` | Total product and variant rows after filtering, before pagination |
| `offset` | Rows skipped |
| `limit` | Rows returned in this response |

Merchant feed endpoint:
```bash
curl "https://www.example.com/us/en/merchant-center-feed.xml"
```

### Indexing best practices

Keep asynchronous indexing work predictable:

- Send only changed products. Unchanged writes are skipped and do not queue indexing. Use `forceUpdate` only to re-index unchanged products, such as after changing `productIndexerConfig` or when populating a new tagged index: it re-indexes every product in the request.
- Keep product values stable between actual changes. Writes compare every field, including all of `custom`. Any difference saves and re-indexes the product, even if it does not affect the index or feed. Values that differ on every write add work and can delay other site updates. Common causes include:
  - Inconsistent array order in `images`, `variants`, `options`, or arrays inside `custom`. Sort arrays consistently; array order matters, but object key order does not.
  - Values in `custom` that change on every publish, such as publish or sync timestamps, generated identifiers, or computed values. Omit them or update them only when the product changes.
- Plan large imports. Each site's updates are processed in order, separately from other sites, so a bulk import delays later updates for the same site until it has been processed. Batch product updates when possible, and schedule large catalog updates during off-peak hours.
- Monitor freshness with each entry's `lastModified`.

## Next steps

- [AEM Network Configuration](/network): Configure URL routing to serve your product index
- [Caching strategy](/caching): Cache behavior, push invalidation, and update propagation
- [Schema Reference](/schema-reference#productbusentry): Detailed reference for all indexable product fields
