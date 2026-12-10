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
    version: "v2.52.2"
    lastReviewedCommit: "6eb5029"
    lastContentCommit: "326cbff"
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
| ![PIM (Product Information Management), ERP (Enterprise Resource Planning) and Other are example sources on the left. All feed Custom Integration (Transform), where you map products to the Product Bus schema, before loading through the Catalog API.](/docs/diagrams/etl-source-overview-light-483ce35d7f0857f4a238e9a862cdbf26954cc497ef1b5c059460db0c9cebe264.jpg) |
| ![PIM (Product Information Management), ERP (Enterprise Resource Planning) and Other are example sources on the left. All feed Custom Integration (Transform), where you map products to the Product Bus schema, before loading through the Catalog API.](/docs/diagrams/etl-source-overview-dark-f680870b6b3311fee36f0432424cce7a7c07aba7bbdd3415b9567f01a77f0c5a.jpg) |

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

[Map source fields to the Product Bus schema](/schema-reference#productbusentry). Missing required fields such as `sku`, `name`, and `path` cause API rejections. Check each mapping: use customer-facing SKUs rather than internal product codes, and include useful optional fields such as `metaDescription` and `metaTitle` that affect SEO.

Map identifiers consistently. Use `gtin` for a Global Trade Item Number (barcode), or `mpn` for a Manufacturer Part Number when no GTIN is available. Map merchant-defined category hierarchies to `productType`, for example `"Home > Kitchen > Blenders"`. Map a Google product taxonomy category to `googleProductCategory`, using its numeric taxonomy ID or full category path.

#### Handle data type conversions

Check price formatting and keep decimal precision consistent across products to avoid display issues.

> **Price-format conflict:** The original guidance calls sending prices as strings (`"99.99"`) a mistake and recommends numbers during schema validation. The [Product Bus price schema](/schema-reference#productbusprice) and the pinned API schema instead define `final` and `regular` as decimal strings. Resolve this conflict before implementing price conversion or validation.

#### Manage product images

Supply [product images](/schema-reference#productbusmedia) through external URLs or pre-uploaded assets. URLs must be publicly accessible; internal CDN URLs requiring authentication will fail. Handle missing images without sending null or broken URLs. See [Image handling](#image-handling) for validation checks.

#### Transform pricing and variant data

Transform [pricing](/schema-reference#productbusprice), inventory, and [variants](/schema-reference#productbusvariant). Use ISO 4217 currency codes such as `"USD"`, not `"dollars"`. Distinguish regular prices from final/sale prices, and map availability accurately so out-of-stock items are not shown as available.

For variants not yet available, map `availabilityDate` as an ISO 8601 date. Map variant-level `gtin` or `mpn` when identifiers differ from the parent product.

#### Handle multi-store configurations

For [multi-language and multi-store configurations](/multi-store), use the correct store and locale codes in product paths. Create separate entries with the correct paths for each store rather than accidental duplicates. Keep each product's translations consistent without mixing languages, and update paths when the store structure changes.

#### Implement error handling

Implement [error handling and retries](/api-reference#error-handling). Check every request's HTTP status rather than assuming success. Retry temporary failures such as network timeouts and rate limits. Log failed products with enough detail for debugging and recovery, and consider a dead letter queue for products that repeatedly fail validation.

## Verifying your ETL pipeline

Validate transformation and loading before production, then monitor data quality throughout the product lifecycle.

### Pre-production validation

Check each part of the transformation before deploying your ETL to production.

#### Schema compliance

Confirm that required fields (`sku`, `name`, `path`) are present and data types match the schema, including strings for names and arrays for images. Resolve the [price-format conflict](#handle-data-type-conversions) before validating prices. Check that image URLs are absolute and publicly accessible and that currency codes follow [ISO 4217](https://www.iso.org/iso-4217-currency-codes.html).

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

Test bulk operations with realistic product counts and confirm that the ETL respects the 50-product request limit. Do not use `delete: true` in these bulk requests.

> **Bulk-deletion availability conflict:** This guide states that bulk deletion is not currently available, but the pinned API descriptor includes a bulk-delete operation. Implementation alone does not establish customer availability. Keep the restriction above until availability is confirmed.

Monitor memory usage and processing time for large batches. Test retry logic by intentionally triggering rate limits. Load test at realistic intervals and rates to avoid wasting resources, exceeding quotas, or incurring unnecessary costs.

## Next steps

- [Getting Started](/getting-started#your-first-product-ingestion): Quick example of creating your first product
- [Limits and guidance](/limits): Bulk operation limits and operational guidance
- [Schema Reference](/schema-reference#productbusentry): Detailed reference for the target Product Bus schema
- [API Reference](/api-reference#bulk-write-products): API endpoints and methods for loading product data
