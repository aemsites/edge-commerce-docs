---
editorial:
  audience: "Developers and solution architects familiar with Edge Delivery Services but new to Edge Commerce"
  type: "tutorial"
  goal: "Route product URLs to the product pipeline, create one product through the API, and view its rendered product page"
  prerequisites: "A provisioned org and site, authorized access to write catalog data and update site routing configuration, and a planned product path such as /us/en/products/test-product"
  success: "The reader retrieves the product with a 200 response and opens its rendered page, which shows the product metadata and JSON-LD"
title: "Getting started with Edge Commerce"
description: "Set up Edge Commerce and ingest the first product."
tags: "aem network routing, bulk operations, rendered html output, structured data, json-ld"
daPath: "/getting-started"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.56.0"
    lastReviewedCommit: "6eb5029"
    lastContentCommit: "59379a6"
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
    lastReviewedCommit: "b8acff4"
    lastContentCommit: "b8acff4"
  helix-product-image-collector:
    version: "v2.0.4"
    lastReviewedCommit: "853fc30"
    lastContentCommit: "853fc30"
migration:
  from: "helix-commerce-documentation/documentation/getting-started.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Getting started with Edge Commerce

Edge Commerce stores product data from commerce systems, Product Information Management (PIM) platforms, and other sources in a unified format. This tutorial takes you through configuring product URL routing, creating a product through the API, and viewing its rendered page.

## Prerequisites

You need:

1. **API access**: An admin session or [service token](/authentication/service-tokens) with permission to write catalog data and update site routing configuration.
2. **Org/site identifiers**: A provisioned organization and site in Edge Delivery Services, and their names.
3. **Product path structure**: A plan for organizing your catalog, such as `/us/en/products/...` or `/products/...`.

## Set up API access

Work with your Adobe representative to provision access for your org and site. Then follow [Set up administrative access](/authentication/setup) to sign in with a one-time password (OTP), add administrators, and create a service token for recurring automation such as catalog ingestion.

For token types, permissions, and role behavior, see [Authentication overview](/authentication/overview), [Roles and permissions](/authentication/roles-permissions), and [Service tokens](/authentication/service-tokens).

## Your first product ingestion

### Step 1: Configure routing

Before creating products, configure AEM Network to route product URLs to the Product Pipeline backend. Replace `{org}` and `{site}` with your values in the URL and configuration body.

Update your site's `public.json`:

```bash
curl --request POST \
  --url https://admin.hlx.page/config/{org}/sites/{site}/public.json \
  --header 'Content-Type: application/json' \
  --data '{
    "mixerConfig": {
        "patterns": {
            "/us/en/products/*": "adobe_productbus"
        },
        "backends": {
            "adobe_productbus": {
                "origin": "pipeline-cloudflare.adobecommerce.live",
                "pathPrefix": "/{org}/{site}/main/"
            }
        }
    }
}'
```

A successful request returns the updated configuration object with status `200`. For errors:

- `401 Unauthorized`: Check that your authorization token is valid.
- `403 Forbidden`: Verify that you have access to the specified org and site.
- `404 Not Found`: Check the org and site names in the URL.

#### What this configuration does

The `patterns` entry routes URLs matching `/us/en/products/*` to `adobe_productbus`. The `backends` entry defines that backend's origin and path prefix.

For example, a request to `https://www.example.com/us/en/products/blender-pro-500` matches the pattern and reaches the Product Pipeline. The pipeline loads the product at `/us/en/products/blender-pro-500` and renders HTML with metadata and JSON-LD.

For URL pattern details, see the [AEM Network Configuration Reference](/network#pattern-based-routing).

### Step 2: Create a simple product

With routing configured, create a product with fields such as SKU, name, price, and images:

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog/us/en/products/test-product.json" \
  -X PUT \
  -H "Authorization: Bearer {your-admin-or-service-token}" \
  -H "Content-Type: application/json" \
  -d '{
    "sku": "test-sku",
    "name": "Test Product",
    "path": "/us/en/products/test-product",
    "url": "https://www.example.com/us/en/products/test-product",
    "description": "A test product with <strong>HTML support</strong>",
    "brand": "test-brand",
    "price": {
      "currency": "USD",
      "regular": "99.99",
      "final": "79.99"
    },
    "images": [
      {
        "url": "https://cdn.example.com/images/test-product.jpg"
      }
    ]
  }'
```

Success returns `201 Created` and the complete product object, including any fields populated automatically during creation.

- `400 Bad Request` typically means required fields are missing or incorrectly formatted. Check the JSON structure and mandatory fields.
- `401 Unauthorized` indicates an invalid API key. Check that you are using the correct key.

### Step 3: Verify the product was created

Retrieve the product to confirm it was stored correctly:

```bash
curl -H "Authorization: Bearer {your-admin-or-service-token}" \
  "https://api.adobecommerce.live/{org}/sites/{site}/catalog/us/en/products/test-product.json"
```

Expect `200 OK` and the full product object matching Step 2. If you receive `404 Not Found`, check that the request path exactly matches the path used to create the product.

### Step 4: View the rendered HTML

With the product stored and routing configured, open its page in your browser:

```text
https://main--{site}--{org}.aem.network/us/en/products/test-product
```

The Product Pipeline fetches the product data and renders it server-side. Confirm that the HTML page contains the product information, metadata in the document head, and JSON-LD structured data for search engines.

## Bulk product ingestion

To create or update multiple products, send a `POST` request to the catalog collection with an `items` array of up to 50 products. Each product path must be unique within the array.

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/catalog" \
  -X POST \
  -H "Authorization: Bearer {your-admin-or-service-token}" \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      {
        "sku": "test-sku",
        "name": "Test Product",
        "path": "/us/en/products/test-product",
        "url": "https://www.example.com/us/en/products/test-product",
        "price": {
          "currency": "USD",
          "regular": "99.99",
          "final": "79.99"
        }
      },
      {
        "sku": "test-sku-2",
        "name": "Test Product 2",
        "path": "/us/en/products/test-product-2",
        "url": "https://www.example.com/us/en/products/test-product-2",
        "price": {
          "currency": "USD",
          "regular": "49.99",
          "final": "39.99"
        }
      }
    ]
  }'
```

All products are validated before any are saved. If any item is invalid, the API returns `400 Bad Request` and saves no items. Otherwise, it creates or updates each product and returns `200 OK` with one entry per submitted product in the `results` array:

```json
{
  "results": [
    {
      "sku": "test-sku",
      "path": "/us/en/products/test-product",
      "status": 200,
      "message": "Product saved successfully."
    },
    {
      "sku": "test-sku-2",
      "path": "/us/en/products/test-product-2",
      "status": 200,
      "message": "Product saved successfully."
    }
  ]
}
```

## Next steps

- [Rendering Guide](/rendering-guide#multiple-output-formats): Learn how products are rendered in different formats
- [Product Indexing Guide](/indexing#product-indexing-configuration): Configure and optimize product indexing
- [API Reference](/api-reference#product-operations): Explore all available API endpoints and operations
- [Schema Reference](/schema-reference#productbusentry): Detailed documentation of all product data fields

| Pagination (Contained) |                |
|------------------------|----------------|
| :icon-arrow: Previous <br> [Overview](/overview)                       | Up Next :icon-arrow:<br>[Data ingestion guide](/data-ingestion) |
