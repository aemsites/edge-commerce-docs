---
editorial:
  audience: "Developers and solution architects who are new to Edge Commerce"
  type: "explanation"
  goal: "Explain the main Edge Commerce components and how product data and storefront requests flow through them"
  success: "The reader can describe how a product change reaches a rendered page, an index and a feed, and can pick the page to read for each component"
title: "Edge Commerce overview"
description: "Overview of Edge Commerce components and data flow."
tags: "system architecture, cdn"
daPath: "/overview"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.56.0"
    lastReviewedCommit: "f8030ce"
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
    lastReviewedCommit: "6ea43b0"
    lastContentCommit: "6ea43b0"
  helix-product-image-collector:
    version: "v2.0.4"
    lastReviewedCommit: "853fc30"
    lastContentCommit: "853fc30"
migration:
  from: "helix-commerce-documentation/documentation/overview.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Edge Commerce overview

Edge Commerce moves product data from commerce systems, Product Information Management (PIM) platforms, and other sources to Edge Delivery Services storefronts. Its components transform and deliver that data for product pages, search indexes, feeds, checkout flows, and customer-facing API responses. Extract, Transform, Load (ETL) processes, indexing, and caching carry product changes from source systems to customer-facing experiences.

### System architecture

Five main components make up the architecture: product data storage, the Edge Commerce API, Product Pipeline, Product Indexer, and AEM Network. Customer-built ETL processes connect commerce systems to Edge Commerce. AEM Network routes incoming requests to Edge Delivery content or Product Pipeline according to URL patterns. Product Indexer creates searchable indexes and merchant feeds from stored product data.

### Key components

#### Product data storage

Product data storage brings together data from one or more sources, such as Product Information Management (PIM) systems, Enterprise Resource Planning (ERP) platforms, and commerce backends, in a single [unified data model](/schema-reference#productbusentry). It supports low-latency retrieval for API and rendering flows. The customer's CDN caches rendered content.

Learn more: [Getting Started](/getting-started#your-first-product-ingestion) | [Schema Reference](/schema-reference#productbusentry)

#### Edge Commerce API

The Edge Commerce REST API provides product data, checkout, customer data, configuration, and operations. It handles [product Create, Read, Update, Delete (CRUD) operations](/api-reference#product-operations), [bulk product upserts](/api-reference#bulk-write-products), [cache management](/api-reference#cache-management-api), [authentication](/authentication/overview), validation, and checkout operations.

Learn more: [Data Ingestion Guide](/data-ingestion#etl-process-overview) | [API Reference](/api-reference#product-operations)

#### Product Pipeline (rendering layer)

Product Pipeline transforms product data into [multiple output formats](/rendering-guide#multiple-output-formats), including HTML pages, JSON data, product indexes, merchant feeds, and XML sitemaps. Its [dual-source model](/rendering-guide#dual-content-sources) combines product data with optional authored Edge Delivery content. It renders server-side for search engine optimization (SEO) and Large Language Model (LLM) crawler performance.

Learn more: [Rendering Guide](/rendering-guide#multiple-output-formats) | [URL Pattern Configuration](/rendering-guide#url-pattern-configuration)

#### Product Indexer (search & feed layer)

Product Indexer builds and updates product indexes after product data changes. It produces three outputs: a [configurable index](/indexing#product-indexing-configuration) for frontend search and filtering, a product sitemap, and a Google Shopping-compatible [Merchant Feed](/indexing#merchant-feed-configuration) for advertising.

Learn more: [Product Indexing Guide](/indexing#product-indexing-configuration) | [Index Access Patterns](/indexing#index-access-patterns)

#### Network (routing layer)

AEM Network provides [pattern-based URL routing](/network#pattern-based-routing) to direct requests to different backends. Its [configuration-driven routing](/network#backend-configuration) can be updated without code deployments.

Learn more: [Common Use Cases](/network#common-use-cases) | [AEM Network Configuration](/network#pattern-based-routing)

### Data flow

Product data starts in commerce systems, such as PIM systems, ERP platforms, or commerce backends. A customer-built ETL process pulls and transforms the data into the required format, then sends it through the Edge Commerce API for storage. After saving product data, the API initiates indexing. The indexer builds the searchable Product Index and generates Google Shopping-compatible Merchant Feeds.

For a product-page request, the customer's CDN receives the request first. AEM Network checks the URL pattern and routes it to the appropriate backend: Edge Delivery Services for content pages or Product Pipeline for product pages. Product Pipeline fetches the product data and can overlay authored AEM content before rendering the response. The CDN caches the rendered response using specific cache keys, allowing selective invalidation when product data changes. Product updates submitted through the Edge Commerce API automatically trigger cache invalidation for affected pages.

## Next steps

- [Getting started](/getting-started): Learn how to set up and create your first product
- [API reference](/api-reference): Complete API documentation for product and checkout operations
- [Schema reference](/schema-reference): Detailed schema documentation for product, order, and address structures

| Pagination (Contained) |                |
|------------------------|----------------|
|                        | Up Next :icon-arrow:<br>[Getting started](/getting-started) |
