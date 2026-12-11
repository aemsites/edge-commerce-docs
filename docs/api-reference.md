---
editorial:
  audience: "Developers building catalog ingestion, indexing, and automation integrations"
  type: "reference"
  goal: "Look up the request, response, authentication, and error behavior of the catalog, index, token, and cache APIs"
  success: "The reader can build a valid catalog, index, or cache request and predict its status codes and side effects"
title: "Edge Commerce API reference"
description: "Human-readable API reference for Edge Commerce operations."
tags: "etag, conditional requests, legacy site tokens, bulk operations, cache invalidation, index management, tagged indices, multi locale paths, payload size limits, full replacement updates, automatic index assignment, deletion cascade, cache purging, image collection, retryable image failures"
llmScope: "Covers the core platform HTTP APIs: product catalog operations, authentication and access, product indexing, site configuration, and cache management. EXCLUDES checkout, payments, orders, estimates, and journals — those are documented on their own topic pages (payments, payments-*, order-lifecycle, order-journal, checkout, estimates), not here."
daPath: "/api-reference"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "6d14d58"
    lastContentCommit: "6d14d58"
  helix-mixer:
    version: "v1.6.1"
    lastReviewedCommit: "b8acff4"
    lastContentCommit: "b8acff4"
  helix-product-pipeline:
    version: "v2.8.2"
    lastReviewedCommit: "759944b"
    lastContentCommit: "759944b"
  helix-product-indexer:
    version: "v2.0.1"
    lastReviewedCommit: "7f3fc84"
    lastContentCommit: "7f3fc84"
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
  from: "helix-commerce-documentation/documentation/api-reference.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Edge Commerce API reference

## Base URL structure

All API endpoints share this base pattern:
```text
https://api.adobecommerce.live/{org}/sites/{site}/{route}
```

The common parameters are `{org}` for your organization identifier, `{site}` for your site identifier, and `{route}` for the API route which varies by operation.

The available API routes include `/catalog{path}` for product operations where `{path}` is the product URL path, `/index{path}` for index management, `/auth/*` for authentication, and checkout routes such as `/estimate/*`, `/orders/*`, and `/places/*`.

## Authentication

All modifying operations (`PUT`, `POST`, `DELETE`) require authentication using a bearer token:

```text
Authorization: Bearer {your-admin-or-service-token}
```

`GET` operations for published data do not require authentication.

For authored guidance on token types, roles, and service tokens, see [Authentication overview](/authentication/overview), [Roles and permissions](/authentication/roles-permissions), and [Service tokens](/authentication/service-tokens).

## Request body size

`POST`, `PUT`, and `PATCH` requests with a declared request body larger than 10 MB are rejected with `413 Payload Too Large` and the error code `ADOBE_COMMERCE_PAYLOAD_TOO_LARGE`.

## Path-based storage

Products are stored and accessed by their URL path. The path determines both the storage location and the product's URL on your site.

### Path requirements

Paths must follow these rules:
- Use lowercase letters (a-z)
- Use numbers (0-9)
- Use hyphens (-) or underscores (_) for word separation
- Use forward slashes (/) for path segments
- Maximum 900 characters
- No uppercase letters or special characters

### Path structure examples

Region and locale segments:
```text
/us/en/products/blender-pro-500.json          # US English
/eu/de/produkte/mixer-pro-500.json            # EU German
/ca/fr/produits/melangeur-pro-500.json        # Canada French
```

Product categories:
```text
/products/electronics/smartphones/iphone-15.json
/products/home/kitchen/blender-pro-500.json
```

Simple structure:
```text
/products/blender-pro-500.json
/items/sku-12345.json
```

### Multi-store and multi-locale

Region and locale information is embedded directly in the path. The same product can exist at different paths for different markets, and each path contains [locale-specific data](/multi-store) like translated names, descriptions, and pricing for SEO.

```text
# US English version
/us/en/products/blender-pro-500.json

# US Spanish version
/us/es/productos/licuadora-pro-500.json

# EU German version
/eu/de/produkte/mixer-pro-500.json
```

## Product operations

Catalog writes and deletes read the site's index registry before changing products. If the registry cannot be read or is malformed, the request returns a retryable `503 Service Unavailable` with no catalog changes made. Retry the request after the registry becomes available.

### Create or update a product

`PUT /{org}/sites/{site}/catalog{path}`

#### Full replacement semantics

The `PUT` operation performs a complete replacement of the product data. The API does not merge with existing data. When updating a product, you must include all fields you want to retain. Any fields omitted from the request will be removed from the stored product.

To update a single field, first fetch the existing product via `GET`, modify the field you need to change, then send the complete object back via `PUT`. The API does not support `PATCH` operations for partial updates.

#### Path handling

The `path` in the URL determines where the product is stored. If the request body includes a `path` field, it must exactly match the path in the URL (without the `.json` extension). If the request body does not include a `path` field, the path from the URL will be automatically inserted into the product data. Mismatched paths will return `400 Bad Request` with an error message.

```bash
# Valid - path matches
PUT /org/sites/site/catalog/us/en/products/blender.json
Body: { "sku": "123", "path": "/us/en/products/blender", ... }

# Valid - no path in body (will be added automatically)
PUT /org/sites/site/catalog/us/en/products/blender.json
Body: { "sku": "123", "name": "Blender", ... }
# Result: path "/us/en/products/blender" added to product data

# Invalid - path mismatch
PUT /org/sites/site/catalog/us/en/products/blender.json
Body: { "sku": "123", "path": "/us/en/products/mixer", ... }
# Error: 400 Bad Request
```

#### Conditional requests

Product responses include an `ETag` header that identifies the stored version. Send this value in `If-Match` to update or delete a product only when it has not changed since it was retrieved. Send `If-Match: *` to require that the product exists, or `If-None-Match: *` to allow a create only when the product does not already exist.

A failed precondition returns `412 Precondition Failed`, and the product is not modified. A successful conditional update returns `200 OK` with a new `ETag`; a create-only request returns `201 Created`. Successful single-product `PUT` requests return the new `ETag` even when no conditional header was provided.

The request body should be a product object (see [Schema Reference](/schema-reference#productbusentry)).

When the request succeeds and the product was created or updated, you'll receive a `201 Created` status along with the complete product object. A `200 OK` status is returned when all products were already up-to-date and no changes were detected. If the product data is invalid, the API returns a `400 Bad Request` with details about the validation errors. A `401 Unauthorized` response indicates that your API key is missing or invalid. Requests with a declared body larger than 10 MB return `413 Payload Too Large`.

Add `?forceUpdate=true` to write and re-index the product even when its data is unchanged. Use this after changing index configuration or to move an existing product into a newly created tagged index. Tagged indices are not backfilled when created. The parameter is also supported on the bulk write endpoints.

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog/us/en/products/blender-pro-500.json" \
  -X PUT \
  -H "Authorization: Bearer {your-api-key}" \
  -H "If-Match: {product-etag}" \
  -H "Content-Type: application/json" \
  -d '{
    "sku": "sku-123",
    "path": "/us/en/products/blender-pro-500",
    "description": "Long product description with <em>HTML support</em>...",
    "name": "Product Name",
    "metaTitle": "Product Name | Brand",
    "metaDescription": "Short SEO description...",
    "gtin": "0123456789012",
    "mpn": "BLENDER-PRO-500",
    "productType": "Home > Kitchen > Blenders",
    "googleProductCategory": "674",
    "url": "https://www.example.com/us/en/products/product-url-key",
    "brand": "ExampleBrand",
    "availability": "InStock",
    "price": {
      "currency": "USD",
      "regular": "129.99",
      "final": "99.99"
    },
    "itemCondition": "NewCondition",
    "metadata": {
      "color": "black",
      "size": "M"
    },
    "options": [
      {
        "id": "finish",
        "label": "Finish",
        "position": 1,
        "values": [
          { "value": "Matte" },
          { "value": "Glossy" }
        ]
      }
    ],
    "aggregateRating": {
      "ratingValue": "4.3",
      "reviewCount": "12",
      "bestRating": "5",
      "worstRating": "1"
    },
    "images": [
      {
        "url": "https://cdn.example.com/images/sku-123/main.jpg",
        "label": "main",
        "roles": ["small", "thumbnail"],
        "video": "https://cdn.example.com/videos/sku-123/overview.mp4"
      }
    ],
    "variants": [
      {
        "sku": "sku-123-RED",
        "name": "Product Name - Red",
        "price": {
          "currency": "USD",
          "regular": "129.99",
          "final": "99.99"
        },
        "url": "https://www.example.com/us/en/products/product-url-key?color=red",
        "images": [
          { "url": "https://cdn.example.com/images/sku-123/red.jpg", "label": "red" }
        ],
        "gtin": "0123456789013",
        "mpn": "BLENDER-PRO-500-RED",
        "description": "Red variant description with <strong>HTML</strong>",
        "availability": "InStock",
        "availabilityDate": "2026-08-01",
        "options": [ { "value": "Red", "id": "color", "uid": "opt-1" } ],
        "itemCondition": "NewCondition",
        "custom": { "material": "aluminum" }
      }
    ],
    "custom": {
      "warranty": "2 years",
      "countryOfOrigin": "USA"
    }
  }'
```

**Note:** The `description` field supports [HTML markup](/schema-reference#html-support) for rich formatting.

**Note:** When providing a `price` object, the `final` and `currency` fields are required. The `regular` field is optional. See [ProductBusPrice](/schema-reference#productbusprice) for details.

### Bulk create or update products

`POST /{org}/sites/{site}/catalog`

Use this endpoint to create or update up to 50 products in one request. The request body is an object with an `items` array. Each product must include a `path` field that specifies where it should be stored. By default, the request performs writes. Set the `delete` query parameter to `true` to delete products instead; a body `delete` flag is supported as an alias and must agree with the query parameter when both are provided.

In write mode, unchanged products are skipped and reported with status `200`. Set `?forceUpdate=true` to rewrite and re-index every item, including unchanged products. The body field `forceUpdate: true` is an alias for the query parameter. If both values are provided, they must agree. Use this option after changing index configuration or to move existing products into a newly created tagged index. Tagged indices are not backfilled when created.

The API validates the complete request before saving or deleting products. If the request envelope is invalid, an item is invalid, or two products have the same `path`, the API returns `400 Bad Request` and performs no operation. Requests with a declared body larger than 10 MB return `413 Payload Too Large`.

Bulk writes return `200 OK` with a `results` array. The array contains one result for each submitted product. Products with no detected changes have a status of `200`; saved products include their individual result status, message, and `etag`.

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog?forceUpdate=true" \
  -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      {
        "sku": "bulk-001",
        "name": "Bulk Product 1",
        "path": "/us/en/products/bulk-product-1",
        "url": "https://www.example.com/us/en/products/bulk-product-1",
        "images": [
          { "url": "https://cdn.example.com/bulk-001.jpg", "label": "main" }
        ]
      },
      {
        "sku": "bulk-002",
        "name": "Bulk Product 2",
        "path": "/us/en/products/bulk-product-2",
        "url": "https://www.example.com/us/en/products/bulk-product-2",
        "images": [
          { "url": "https://cdn.example.com/bulk-002.jpg", "label": "main" }
        ]
      }
    ]
  }'
```

Alternatively, provide the flag in the request body:

```json
{
  "forceUpdate": true,
  "items": [
    {
      "sku": "bulk-001",
      "name": "Bulk Product 1",
      "path": "/us/en/products/bulk-product-1"
    }
  ]
}
```

Example response:

```json
{
  "results": [
    {
      "sku": "bulk-001",
      "path": "/us/en/products/bulk-product-1",
      "status": 201,
      "message": "Product saved successfully.",
      "etag": "\"9f0e\""
    },
    {
      "sku": "bulk-002",
      "path": "/us/en/products/bulk-product-2",
      "status": 200,
      "message": "No changes detected"
    }
  ]
}
```

#### Image processing behavior

Image processing is synchronous when you submit 10 or fewer products with 10 or fewer total images. For larger requests, images are queued for asynchronous background processing. When processed asynchronously, products initially point to the external URLs you provided in the request. After processing completes, image URLs are transformed to relative paths (e.g., `./media_{image-hash}.png`). External images are fetched, deduplicated via SHA-1 hashing, and stored in the media bus.

When synchronous image processing fails, the product is still saved with the external image URL. Failures with retryable errors are handed to the image collector after a 30-second delay. Images that fail permanently, such as with a `404` response, are not requeued. If you resubmit an unchanged product whose image remains uncollected, the product is skipped; use `forceUpdate=true` to write the product and retry image collection.

Learn more about [image handling](/schema-reference#productbusmedia) in the schema reference.

#### Bulk deletion

To delete products, send the bulk request with `?delete=true`. Each item must be an object containing an extensionless product `path`. Deletes are unconditional and duplicate paths are processed once. The API validates all items before deleting anything.

Use `?forceUpdate=true` with bulk deletion to emit an index-removal event for each item that returns `404` because the product is already absent from the catalog. This can clear an orphaned path-based index entry. An already deleted product cannot be targeted in a tagged index because its tags are no longer available; rebuild that tagged index instead. The request body may include `forceUpdate: true` as an alias; if both the query parameter and body field are provided, they must have the same value.

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog?delete=true&forceUpdate=true" \
  -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      { "path": "/us/en/products/blender-pro-500" },
      { "path": "/us/en/products/blender-pro-750" }
    ]
  }'
```

The response is `200 OK` with a `results` array. Each result reports `200` for a deleted product, `404` when the product was not found, or `500` when deletion failed. The body `delete: true` flag can be used instead of the query parameter. If both selectors are present, they must have the same value.

### Deprecated bulk create or update endpoint

`POST /{org}/sites/{site}/catalog/*`

This endpoint is deprecated. Use `POST /{org}/sites/{site}/catalog` with the `{ "items": [...] }` request envelope instead.

The deprecated endpoint accepts an array of up to 50 product objects. Each product must include a `path` field. Its response format differs from the current bulk endpoint. Add `?forceUpdate=true` to rewrite and re-index unchanged products.

### Get a product by path

`GET /{org}/sites/{site}/catalog{path}`

Authentication is not required for published data. The API returns the product object and an `ETag` response header if found, or a `404 Not Found` if no product exists at the specified path.

```bash
curl -i "https://api.adobecommerce.live/{org}/sites/{site}/catalog/us/en/products/blender-pro-500.json"
```

### Delete a product

`DELETE /{org}/sites/{site}/catalog{path}`

This endpoint requires authentication. A successful deletion returns `204 No Content`. If the product doesn't exist at the specified path, you'll receive a `404 Not Found` response. You can send `If-Match` or `If-None-Match` to conditionally delete the product. A failed precondition returns `412 Precondition Failed`, and the product remains in place.

A single `DELETE` always emits an index-removal event, including when the product already returns `404`, so repeating a delete can clear an orphaned path-based index entry. An already deleted product cannot be removed from a tagged index because its tags are no longer available; rebuild that tagged index instead. This behavior does not occur when a conditional request fails with `412 Precondition Failed`.

```bash
curl -X DELETE \
  -H "Authorization: Bearer {your-api-key}" \
  -H "If-Match: {product-etag}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/catalog/us/en/products/blender-pro-500.json"
```

#### What happens when a product is deleted

When you delete a product, several systems are updated:

| System | Timing | Effect |
|--------|--------|--------|
| Product Bus storage | Immediate | Product data removed; `GET` requests return `404` |
| Product JSON endpoint | Immediate | Returns `404 Not Found` |
| HTML product page | Immediate | Returns `404 Not Found` |
| Product index | Asynchronous | Removed within 10 minutes |
| Merchant feed | Asynchronous | Removed within 10 minutes |
| Sitemap | Asynchronous | Removed when index updates |

The product is removed from storage immediately, so direct requests to the product's JSON or HTML endpoints will return `404` right away. However, the product index, merchant feed, and sitemap are updated asynchronously by the Product Indexer, which processes deletion events within its normal indexing cycle.

The API also attempts to purge the cache for successfully deleted products. Cache purging is best-effort; if it fails, cached responses may persist until the cache TTL expires.

## Authentication API

### Rotate legacy site token

`POST /{org}/sites/{site}/auth/token`

This legacy endpoint requires authentication with the current site token. On success, it returns a newly generated site token that replaces the current one. For new automation, prefer [service tokens](/authentication/service-tokens).

```bash
curl -X POST \
  -H "Authorization: Bearer {your-current-site-token}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/auth/token"
```

See also [Security](/security) for token management recommendations.

### Set explicit legacy site token

`PUT /{org}/sites/{site}/auth/token`

This legacy endpoint requires authentication with the current site token. Provide your desired key value in the request body as `{ "token": "new-key-value" }`. The API confirms the update on success. For new automation, prefer [service tokens](/authentication/service-tokens).

```bash
curl -X PUT \
  -H "Authorization: Bearer {your-current-site-token}" \
  -H "Content-Type: application/json" \
  -d '{"token": "new-custom-key"}' \
  "https://api.adobecommerce.live/{org}/sites/{site}/auth/token"
```

## Index API

The Index API allows you to manage product indices, which are used by the Product Indexer to organize products into queryable collections. Before products can be indexed at a specific path, an index must be created at that path.

### Automatic index assignment

When you create or update a product, it is automatically added to an index based on its path and, when applicable, its index tags. A product is added to every matching tagged index. If none of the product's tags matches a tagged index, the product is assigned to the first path-based index found by traversing up the directory tree from the product's location.

For example, a product at `/us/en/products/electronics/phone.json` would be checked against path-based indexes in this order:
1. `/us/en/products/electronics/index.json`
2. `/us/en/products/index.json`
3. `/us/en/index.json`
4. `/us/index.json`
5. `/index.json`

A tagged index is not backfilled when created. Products join it on their next changed write or when written with `?forceUpdate=true`. If no matching tagged or path-based index exists, the product is stored but not indexed until an appropriate index is created and the product is written again.

### Create an index

`POST /{org}/sites/{site}/index{path}`

Creates an index at the specified path. The path must end with `/index.json`. Omit the request body to create a path-based index. To create a tagged index, provide an optional body such as `{ "tag": "sale" }`. Tagged indices require the site's `tagIndexSplitting` experimental flag, cannot be created on the root index, and each tag can be used by only one index.

The `tag` value is trimmed and lowercased before validation. It must contain lowercase letters, digits, hyphens, underscores, or colons, start with a letter or digit, and be no more than 64 characters. A tag cannot be changed after the index is created.

This endpoint requires authentication. On success, returns `201 Created`. If an index or tag already exists at this path or elsewhere on the site, returns `409 Conflict`.

A path-based index queues existing products under its path for indexing. A tagged index starts empty; products join it when their next changed write or `forceUpdate` write includes the matching tag.

```bash
# Create a path-based index
curl -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/index/us/en/products/index.json"
```

```bash
# Create a tagged index
curl -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{ "tag": "sale" }' \
  "https://api.adobecommerce.live/{org}/sites/{site}/index/sale/index.json"
```

### Delete an index

`DELETE /{org}/sites/{site}/index{path}`

Deletes the index and its merchant feed at the specified path, and removes the index from the registry. This endpoint requires authentication. On success, returns `204 No Content`. If no index exists at the specified path, returns `404 Not Found`. If the registry cannot be updated, the API returns `502 Bad Gateway` and does not delete the index.

Products in a deleted tagged index are not moved elsewhere automatically. They rejoin a path-based or other tagged index on their next changed or `forceUpdate` write, or when a covering path-based index is recreated.

```bash
curl -X DELETE \
  -H "Authorization: Bearer {your-api-key}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/index/us/en/products/index.json"
```

### List all indices

`GET /{org}/sites/{site}/index`

Returns a list of all indices for a site. Tagged indices include their `tag`. On success, returns `200 OK` with the following response body:

```json
{
  "indices": [
    { "path": "/us/en/products/index.json", "lastModified": "2026-01-15T10:30:00Z" },
    { "path": "/sale/index.json", "lastModified": "2026-01-16T10:30:00Z", "tag": "sale" }
  ]
}
```

## Catalog API

### List all products

`GET /{org}/sites/{site}/catalog`

Returns all products for a site. Requires `catalog:read` permission. Results are paginated.

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog"
```

## Cache management API

`POST /{org}/sites/{site}/cache`

Triggers bulk CDN cache purges for a list of products. This is useful for manually invalidating cached product pages when needed.

Product purges target only the extensionless and `.json` product path keys. Authored-content cache keys are excluded because they are purged when authored content is published. This reduces CDN purge quota usage.

**Request headers:**

| Header | Description |
|--------|-------------|
| `x-cache-api-key` | Authentication key for cache API access |

**Request body:**

```json
{
  "products": [
    { "sku": "sku-123", "path": "/us/en/products/blender-pro-500" }
  ]
}
```

On success, returns `200 OK`.

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/cache" \
  -X POST \
  -H "x-cache-api-key: {your-cache-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "products": [
      { "sku": "sku-123", "path": "/us/en/products/blender-pro-500" }
    ]
  }'
```

## Next steps

- [Schema Reference](/schema-reference#productbusentry): Detailed reference for all product data fields and structures
- [Data Ingestion Guide](/data-ingestion#etl-process-overview): Build ETL processes to load product data at scale
- [Limits and guidance](/limits): API limits and operational guidance