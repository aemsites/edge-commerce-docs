---
editorial:
  audience: "Developers and integration architects building a product ETL process"
  type: "how-to"
  goal: "Build and verify an ETL process that maps source product data to the Product Bus schema and loads it through the single-product and bulk catalog endpoints"
  prerequisites: "Read access to the source product system, an admin session or service token that can write catalog data, and familiarity with the product schema and path conventions"
  success: "A sample of source products loads with 200 or 201 results, reads back through the catalog endpoint with matching fields, and appears in the index and rendered page within the documented indexing delay"
title: "Product data ingestion guide"
description: "ETL patterns and data ingestion guidance for Product Bus."
tags: "rate limits, retries, timeouts, gtin, production monitoring, validation tooling, structured data, json-ld"
daPath: "/data-ingestion"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.90.2"
    lastReviewedCommit: "dedc231"
    lastContentCommit: "dedc231"
  helix-mixer:
    version: "v1.6.1"
    lastReviewedCommit: "b8acff4"
    lastContentCommit: "b8acff4"
  helix-product-pipeline:
    version: "v2.8.2"
    lastReviewedCommit: "5f3de79"
    lastContentCommit: "5f3de79"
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
    lastReviewedCommit: "6ea43b0"
    lastContentCommit: "6ea43b0"
  helix-product-image-collector:
    version: "v2.0.4"
    lastReviewedCommit: "853fc30"
    lastContentCommit: "853fc30"
migration:
  from: "helix-commerce-documentation/documentation/data-ingestion.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Product data ingestion guide

## Data ingestion and Extract, Transform, Load (ETL)

Build an ETL process to convert source product data into the Product Bus format and load it through the Edge Commerce API.

Before you begin, you need read access to the source product system, an admin session or service token with permission to write catalog data, and familiarity with the [product schema](/schema-reference#productbusentry) and your product path conventions.

### ETL process overview

| Diagram |
| --- |
| ![PIM (Product Information Management), ERP (Enterprise Resource Planning) and Other are example sources on the left. All feed Custom Integration (Transform), where you map products to the Product Bus schema, before loading through the Catalog API.](/docs/diagrams/etl-source-overview-light-b3910a5c5237b7fcf78146aba146a35c73ae021194353bbe7ce1fa3caf7919b0.jpg) |
| ![PIM (Product Information Management), ERP (Enterprise Resource Planning) and Other are example sources on the left. All feed Custom Integration (Transform), where you map products to the Product Bus schema, before loading through the Catalog API.](/docs/diagrams/etl-source-overview-dark-47a51f00d611f86029221da05cd3a6cee371cacbab898ebbb475a6e13c326b0a.jpg) |

1. **Extract:** Retrieve products from your Product Information Management (PIM) platform, Enterprise Resource Planning (ERP) system, commerce platform, or other databases.
2. **Transform:** Map source data to the [Product Bus schema](/schema-reference#productbusentry).
3. **Load:** Send transformed data to the [Edge Commerce API](/api-reference#create-or-update-a-product). Use HTTP `PUT` for individual products or the bulk endpoint for batches.

### Your responsibility

You build and maintain the ETL process. Its implementation depends on your organization's source systems, data formats, and business requirements.

### Common ETL approaches

- **Scheduled batches:** Sync the full catalog or changed products nightly or at other intervals.
- **Event-driven updates:** Sync in real time when products change in source systems.
- **Hybrid:** Combine full-catalog batches with event-driven updates for real-time changes.

Event-driven updates are the most efficient approach for ongoing synchronization. Scheduled full-catalog syncs when nothing has changed use unnecessary computing resources, increase processing time, and contribute to unnecessary carbon dioxide emissions. Syncing only changed products reduces that environmental impact, improves sync performance, and keeps the catalog current in real time.

### ETL implementation considerations

#### Map your source data fields

[Map source fields to the Product Bus schema](/schema-reference#productbusentry). Missing required fields such as `sku` and `name` cause API rejections. Bulk products must also include `path`. For a single-product `PUT`, an omitted `path` is taken from the request URL; if supplied, it must match that URL path without the `.json` suffix. Check each mapping: use customer-facing SKUs rather than internal product codes, and include useful optional fields such as `metaDescription` and `metaTitle` that affect SEO.

Map identifiers consistently. Use `gtin` for a Global Trade Item Number (barcode), or `mpn` for a Manufacturer Part Number when no GTIN is available. Map merchant-defined category hierarchies to `productType`, for example `"Home > Kitchen > Blenders"`. Map a Google product taxonomy category to `googleProductCategory`, using its numeric taxonomy ID or full category path.

#### Handle data type conversions

Send `price.final` and `price.regular` as decimal strings, such as `"99.99"`, as defined in the [Product Bus price schema](/schema-reference#productbusprice). Keep decimal precision consistent across products to avoid display issues.

#### Manage product images

Supply [product images](/schema-reference#productbusmedia) through external URLs or pre-uploaded assets. URLs must be publicly accessible; internal CDN URLs requiring authentication will fail. Handle missing images without sending null or broken URLs. See [Image handling](#image-handling) for validation checks.

#### Transform pricing and variant data

Transform [pricing](/schema-reference#productbusprice), inventory, and [variants](/schema-reference#productbusvariant). Use ISO 4217 currency codes such as `"USD"`, not `"dollars"`. Distinguish regular prices from final/sale prices, and map availability accurately so out-of-stock items are not shown as available.

For variants not yet available, map `availabilityDate` as an ISO 8601 date. Map variant-level `gtin` or `mpn` when identifiers differ from the parent product.

#### Handle multi-store configurations

For [multi-language and multi-store configurations](/multi-store), use the correct store and locale codes in product paths. Create separate entries with the correct paths for each store rather than accidental duplicates. Keep each product's translations consistent without mixing languages, and update paths when the store structure changes.

#### Implement error handling

Check every request's HTTP status rather than assuming success; see [Errors](/schema-reference#errors) for error response formats. Log failed products with enough detail for debugging and recovery, and consider a dead letter queue for products that repeatedly fail validation.

When catalog rate-limit enforcement is enabled, an over-limit request is rejected with HTTP `429` before its body is parsed or validated. The response includes `Retry-After: 10` and `x-error-code: ADOBE_COMMERCE_RATE_LIMITED`, with this JSON body:

```json
{
  "code": "ADOBE_COMMERCE_RATE_LIMITED",
  "message": "rate limit exceeded, retry in 10 seconds",
  "retryable": true,
  "details": {
    "retryAfterSeconds": 10
  }
}
```

Handle this response as follows:

1. **Retain the rejected request.** This catalog limiter rejects the entire request before any products are written. For a bulk request, retain the whole batch rather than looking for per-item results. A `429` does not establish that its data or credentials are valid; a later attempt can still fail validation or authentication.
2. **Pause related workers.** Coordinate workers that share an organization/site and client IP. Catalog reads, writes, and deletes, including bulk requests, consume the same allowance, so polling catalog reads during the pause also competes with ingestion. Do not add workers to work around the limit.
3. **Wait at least 10 seconds.** Read the delay from `Retry-After`, in seconds; `details.retryAfterSeconds` carries the same value. The 10-second delay is a conservative full-window wait, not an exact reset countdown or a guarantee that the next request will succeed. Do not parse the human-readable `message` for timing.
4. **Retry through the same paced queue as new work.** Add jitter after the minimum wait to avoid synchronized retries. For repeated rejections, increase the wait, for example to 20 then 40 seconds plus jitter. These longer waits are client policy choices. Never let jitter or a client-side delay cap shorten the server's requested wait, and do not release all waiting batches at once. Follow the [rate guidance](/limits#api-rate-limits).
5. **Stop at a retry budget.** Set a maximum attempt count and an overall deadline. If another retry would exceed either, retain the failed work for later recovery and alert the operator instead of retrying indefinitely.

Do not retry validation or authentication failures unchanged: correct the data or credentials first. Treat a timeout separately from this explicit `429`, because a lost response does not establish whether a write completed. Reconcile the stored product before replaying an uncertain write, especially if newer updates may have arrived. Likewise, do not replay an old rejected batch over newer product updates queued during the wait.

Verify the retry policy with mocked responses before a live ingestion run. Use the `429` response above followed by a successful response, and cover repeated rejections and a later validation failure. Also test a missing or invalid retry delay using a conservative client-side backoff. Confirm that workers coordinate the pause, wait at least the supplied delay, retain the batch, stop at the retry budget, and resume without a burst. Record retry counts, wait durations, and final outcomes without logging bearer tokens.

## Verifying your ETL pipeline

Validate transformation and loading before production, then monitor data quality throughout the product lifecycle.

### Pre-production validation

Check each part of the transformation before deploying your ETL to production.

#### Schema compliance

Confirm that `sku` and `name` are present, and include `path` for every bulk product. For a single-product `PUT`, the API supplies an omitted `path` from the request URL. Confirm that data types match the schema, including strings for names, decimal strings for prices, and arrays for images. Check that image URLs are absolute and publicly accessible and that currency codes follow [ISO 4217](https://www.iso.org/iso-4217-currency-codes.html).

#### Field mapping accuracy

Compare a sample of source products with the transformed Product Bus output. Check prices, descriptions, and attributes against their intended fields. Verify that HTML renders with proper markup and no escaped entities, and that parent-child SKU relationships are preserved for variants.

#### Image handling

Test every image URL with HTTP `GET` to confirm public access, and verify that all URLs use HTTPS. Include products with missing images to test graceful handling.

#### Multi-store and localization

Check paths against the store and locale hierarchy, confirm that each store view uses the correct language, and look for accidental product duplication across stores. Test store/locale combinations with special characters in their paths.

### Production monitoring

Continuously monitor the deployed ETL for data quality issues:

- **API responses:** Track status codes for every request and alert on elevated rates of `400`, `401`, `403`, `404`, and `500` responses. Log failed requests with full request/response bodies for debugging. Monitor API latency for performance degradation.
- **Data quality:** Randomly sample products through the API and check field accuracy. Verify that updates arrive within expected timeframes and deleted products are removed from the Product Bus. Monitor for duplicate SKUs across different paths.
- **Indexes:** Confirm products appear in the product index within 10 minutes of creation. Check indexed fields against `productIndexerConfig`, verify that products with `"robots": "noindex"` are excluded, and monitor sitemap completeness. After changing index configuration, use the API's force-update option to reprocess unchanged products so they are re-indexed.
- **End-to-end behavior:** Periodically test the full flow from source system through ETL and Product Bus to the rendered page. Check HTML metadata and JSON-LD structured data, page rendering on both staging and production domains, and cache invalidation after product updates.

### Common validation tools

Use API requests to check stored data and index inclusion:

```bash
# Verify product was created correctly
curl -H "Authorization: Bearer {your-api-key}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/catalog/{store}/{locale}/products/{product-path}.json"

# Check product appears in index
curl "https://main--{site}--{org}.aem.network/{store}/{locale}/index.json" | grep "{sku}"
```

Build a validation script that:

1. Fetches a sample of products from the source system.
2. Runs them through the ETL transformation.
3. Sends individual products to the API with `PUT`, or batches with `POST`.
4. Reads stored products with `GET` and compares them with the expected output.

Run this validation daily or after every ETL deployment.

For bulk loading, send an object with an `items` array to `POST /{org}/sites/{site}/catalog`:

```bash
curl -X POST \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  "https://api.adobecommerce.live/{org}/sites/{site}/catalog" \
  --data '{
    "items": [
      {
        "sku": "{sku}",
        "name": "{product-name}",
        "path": "/{store}/{locale}/products/{product-path}"
      }
    ]
  }'
```

The endpoint accepts up to 50 products per request. It validates every item before saving any products; if any item is invalid, the request is rejected and no products in that batch are saved. A successful response has a `results` array with one result per submitted product, including unchanged products.

Test bulk operations with realistic product counts and confirm that the ETL respects the 50-product request limit. Do not set `delete: true` or `?delete=true` in upsert requests. Either one switches the request to [bulk deletion](/api-reference#bulk-deletion).

Monitor memory usage and processing time for large batches. Test retry logic with mocked rate-limit responses as described in [Implement error handling](#implement-error-handling). Run load tests against a stage environment, not production, at realistic intervals and rates to avoid wasting resources, exceeding quotas, or incurring unnecessary costs.

## Next steps

- [Getting Started](/getting-started#your-first-product-ingestion): Quick example of creating your first product
- [Limits and guidance](/limits): Bulk operation limits and operational guidance
- [Schema Reference](/schema-reference#productbusentry): Detailed reference for the target Product Bus schema
- [API Reference](/api-reference#bulk-create-or-update-products): API endpoints and methods for loading product data
