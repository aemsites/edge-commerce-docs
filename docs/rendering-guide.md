---
editorial:
  audience: "Developers and SEO-focused implementers building product pages"
  type: "reference"
  goal: "Look up which URL returns each rendered output and which Product Bus fields produce each head tag, JSON-LD property, body element, and authored-content merge"
  success: "The reader can trace a product field to its rendered location and choose between metadata, jsonld, jsonldExtensions, and authored content to change the output"
title: "Product rendering guide"
description: "Render product data as HTML, JSON, indexes, feeds, and sitemaps."
tags: "json-ld, dual content sources, stage pricing, edge content fallback, hreflang, open graph, edge content redirects, data attributes, catalog price rules, google merchant center, aggregate rating, meta image"
daPath: "/rendering-guide"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.56.0"
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "1c6fd97"
  helix-mixer:
    version: "v1.6.1"
    lastReviewedCommit: "b8acff4"
    lastContentCommit: "b8acff4"
  helix-product-pipeline:
    version: "v2.16.1"
    lastReviewedCommit: "b62c64b"
    lastContentCommit: "b62c64b"
  helix-product-indexer:
    version: "v2.0.1"
    lastReviewedCommit: "7f3fc84"
    lastContentCommit: "7f3fc84"
  helix-product-indexer-pump:
    version: "v2.0.1"
    lastReviewedCommit: "b745180"
    lastContentCommit: "b745180"
  helix-product-shared:
    version: "v1.5.3"
    lastReviewedCommit: "6ea43b0"
    lastContentCommit: "6ea43b0"
  helix-product-image-collector:
    version: "v2.0.1"
    lastReviewedCommit: "853fc30"
    lastContentCommit: "853fc30"
migration:
  from: "helix-commerce-documentation/documentation/rendering-guide.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Product rendering guide

## Multiple output formats

The Product Pipeline renders five formats, each with its own URL pattern:

### 1. HTML pages

Server-rendered product pages include metadata and JSON-LD for SEO. Client-side JavaScript can enhance the Document Object Model (DOM) for interactivity.

```text
https://www.example.com/us/en/products/t1000-blender
```

### 2. JSON data

Complete product data for JavaScript applications and mobile apps.

```text
https://www.example.com/us/en/products/t1000-blender.json
```

### 3. Product indexes

Searchable, paginated catalog data supports frontend search, filtering, and catalog management. As products change, the Product Indexer asynchronously maintains two indexes: a configurable product index for frontend applications and a Google Shopping-compatible merchant feed for advertising.

```text
https://www.example.com/us/en/index.json
https://www.example.com/us/en/index.json?limit=50&offset=0
```

Your site's `public` config controls which product properties are extracted and indexed. Results are sorted by product path, with each product followed by its variant rows; responses include `total`, `offset`, and `limit`.

See the [Product Indexing Guide](/indexing) for configuration, property path syntax, access patterns, and troubleshooting.

### 4. Merchant feeds

Google Shopping-compatible feeds are generated automatically from Product Bus data without configuration.

```text
https://www.example.com/us/en/merchant-center-feed.xml
```

Use `merchant-center-feed.xml` at the index location: `/us/en/index.json`, for example, corresponds to `/us/en/merchant-center-feed.xml`.

The feed includes title, description, price, images, and availability, plus these fields when present in feed data:

- `g:sale_price` and `g:sale_price_effective_date`: Sale pricing and its active interval.
- `g:availability_date`: Future availability.
- `g:additional_image_link`: One element per additional image.

Relative primary and additional image URLs become absolute; existing HTTP and HTTPS URLs are preserved. See [Catalog price rules](#catalog-price-rules) for the effect of active promotions.

Submit the feed URL directly to Google Merchant Center. See the [Product Indexing Guide](/indexing#merchant-feed-configuration) for field extraction and configuration.

### 5. XML sitemaps

The pipeline transforms Product Index data into standard sitemap XML so search engines can discover and index your catalog.

```text
https://www.example.com/us/en/sitemap.xml
```

Use `sitemap.xml` at the index location. Entries follow the URL resolution and filtering rules below.

#### Configuration

Configure sitemaps with `productSitemapConfig` in your site's `public.json`:

```json
{
  "productSitemapConfig": {
    "lastmod": "YYYY-MM-DD",
    "extension": ".html"
  }
}
```

`lastmod` formats the `<lastmod>` element using [Day.js format tokens](https://day.js.org/docs/en/display/format). Examples include `"YYYY-MM-DD"` for an ISO date (2025-12-01) and `"YYYY-MM-DDTHH:mm:ssZ"` for an ISO datetime with timezone. Dates are formatted in UTC. The element is omitted if this option is unset or the entry has no valid `lastModified` value.

`extension` defaults to an empty string and applies only to URLs built from `path`; see [URL resolution logic](#url-resolution-logic).

#### URL resolution logic

For each unfiltered entry, the sitemap uses its explicit `url` when present. Otherwise, it concatenates the site's host, the entry's `path`, and the configured `extension`. Entries with neither `url` nor `path` are omitted.

With `extension: ".html"`, the fallback path `/products/my-product` becomes `/products/my-product.html`; an explicit URL such as `https://example.com/my-product` remains unchanged. The fallback does not check for an existing suffix, so use an extensionless `path` when configuring an extension.

#### Filtering

Products whose `metadata.robots` value contains `noindex` are excluded. The indexer records this as `filters.noindex: true` on the index entry, not as a [`ProductBusEntry`](/schema-reference#productbusentry) field to add directly to product data. See the [Product Indexing Guide](/indexing) for indexing and filtering configuration.

#### Example sitemap output

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://www.example.com/us/en/products/t1000-blender</loc>
    <lastmod>2025-12-01</lastmod>
  </url>
  <url>
    <loc>https://www.example.com/us/en/products/premium-mixer</loc>
    <lastmod>2025-12-01</lastmod>
  </url>
</urlset>
```

#### Using the sitemap

Submit the URL under Search Console → Sitemaps in Google Search Console, or in the Sitemaps section of Bing Webmaster Tools. You can also reference it in robots.txt:

```text
Sitemap: https://www.example.com/us/en/sitemap.xml
```

## Data rendering locations

These sections map Product Bus properties to HTML output.

| Diagram |
| --- |
| ![Product Bus fields and authored AEM content feed HTML rendering. Explicit authored metadata takes precedence for matching keys in the HTML head. The body includes product name, price and media, then product description followed by authored content, then variant sections when present. Descriptions accept HTML or plain text. A separate Product Bus branch generates JSON-LD in the HTML head; authored title and description overrides do not automatically change it. jsonldExtensions shallow-merges generated data, while a non-empty jsonld replaces it.](/docs/diagrams/product-rendering-data-flow-light-b4837f6d418821f691b08968fa7ccfb891142302f2e5210e4fcd0581ba1284dd.jpg) |
| ![Product Bus fields and authored AEM content feed HTML rendering. Explicit authored metadata takes precedence for matching keys in the HTML head. The body includes product name, price and media, then product description followed by authored content, then variant sections when present. Descriptions accept HTML or plain text. A separate Product Bus branch generates JSON-LD in the HTML head; authored title and description overrides do not automatically change it. jsonldExtensions shallow-merges generated data, while a non-empty jsonld replaces it.](/docs/diagrams/product-rendering-data-flow-dark-844e398687231b8383720ac62cb918ea94c9d52b47466e08d255d3bf21d5187d.jpg) |

### HTML `<head>` metadata

Before rendering the head, the pipeline merges explicitly authored metadata into Product Bus metadata. Authored values override matching keys. Title and description names are resolved case-insensitively; empty values count as unset.

| Element | Source, in precedence order |
|---------|-----------------------------|
| `<title>` | Explicit `metadata.title`, then `metaTitle`, then `name` |
| `<link rel="canonical">` | Product `url` |
| `<meta name="description">` | Explicit `metadata.description`, then `metaDescription`, then the first 25 words of `description` with HTML stripped, then a generated authored-page description, then an empty string |
| `<meta name="sku">` | Product SKU |
| `<meta name="type">` | Product type, when provided |

A truncated product description ends with `...`. A generated authored-page title never replaces the product title, and a generated authored-page description is used only when Product Bus supplies no description. To override product values, set title and description metadata explicitly. See [How it works](#how-it-works) under Dual content sources for generated-value detection and its caveats.

#### Open Graph tags

- `og:title`: Explicit `metadata["og:title"]`, otherwise the resolved HTML title.
- `og:description`: Explicit `metadata["og:description"]`, otherwise the resolved HTML description.
- `og:url`: Product `url`.
- `og:image`: `metaImage` when set, otherwise the first image's URL from `images`.

Set `metaImage` for a dedicated social image:

```json
{
  "metaImage": "https://cdn.example.com/images/blender-social.jpg"
}
```

See [Meta image](/schema-reference#meta-image) for product-write requirements.

#### Twitter Card tags

- `twitter:card`: Defaults to `"summary_large_image"`.
- `twitter:title`: Explicit `metadata["twitter:title"]`, otherwise the resolved `og:title`.
- `twitter:description`: Explicit `metadata["twitter:description"]`, otherwise the resolved `og:description`.
- `twitter:image`: Defaults to the same image as `og:image`.

#### Custom metadata

Except for specially handled title, description, and hreflang keys, `metadata` properties become `<meta>` tags with the key as `name`. A matching generated `meta[name]` has its content replaced rather than duplicated; names are compared case-insensitively. For example, `metadata["twitter:card"]` replaces the generated card value.

This replacement rule does not apply to Open Graph tags, which use `property`, not `name`. For their title, description, and default social image, use the fields under [Open Graph tags](#open-graph-tags).

#### Hreflang alternate links

Metadata keys prefixed with `hreflang-` produce `<link rel="alternate">` tags instead of `<meta>` tags, declaring alternate-language or alternate-region product pages for SEO.

```json
{
  "sku": "product-123",
  "metadata": {
    "hreflang-en-us": "https://www.example.com/us/en/products/product-abc",
    "hreflang-de": "https://www.example.com/de/products/product-abc",
    "hreflang-fr-fr": "https://www.example.com/fr/fr/products/product-abc",
    "hreflang-x-default": "https://www.example.com/us/en/products/product-abc"
  }
}
```

**Renders as:**
```html
<head>
  ...
  <link rel="alternate" hreflang="en-us" href="https://www.example.com/us/en/products/product-abc">
  <link rel="alternate" hreflang="de" href="https://www.example.com/de/products/product-abc">
  <link rel="alternate" hreflang="fr-fr" href="https://www.example.com/fr/fr/products/product-abc">
  <link rel="alternate" hreflang="x-default" href="https://www.example.com/us/en/products/product-abc">
  ...
</head>
```

The suffix after `hreflang-` becomes the locale, lowercased with underscores replaced by hyphens. Both `hreflang-en_US` and `hreflang-en-us`, for example, produce `hreflang="en-us"`. Entries without a locale suffix or URL value are omitted.

`hreflang-x-default` designates the fallback for users whose language or region matches no other entry. Google recommends this catch-all whenever the same product has multiple locale-specific URLs.

### JSON-LD structured data

The pipeline generates a schema.org Product object and injects it into `<head>` as `<script type="application/ld+json">`.

#### Product object

The object has `@context: "https://schema.org"` and `@type: "Product"`. Product data supplies these fields when present:

- `@id` and `url`: Canonical product `url`.
- `sku`, `gtin`, and `name`: Product values, with `name` falling back to `metaTitle`.
- `description`: `metaDescription`, otherwise `description` with HTML stripped and whitespace trimmed.
- `brand`: A Brand object.
- `image`: An array of resolved image URLs, omitting missing URLs.
- `offers`: An array of Offer objects.
- `custom`: Preserved as an object.
- `weight`: A schema.org `QuantitativeValue`.
- `aggregateRating`: Generated when the checks below pass.

[Weight](/schema-reference#productbusweight) requires a numeric value and a supported unit. It uses UN/CEFACT unit codes: `kg`→`KGM`, `g`→`GRM`, `lb`→`LBR`, `oz`→`ONZ`. The original unit string is preserved in `unitText` so storefronts can map the value back to the Product Bus unit.

Provide `aggregateRating` to generate an AggregateRating node:

```json
{
  "aggregateRating": {
    "ratingValue": "4.8",
    "reviewCount": "312",
    "bestRating": "5",
    "worstRating": "1"
  }
}
```

String rating values become numbers in JSON-LD. The node is omitted if:

- `ratingValue` is absent or non-numeric.
- Neither `ratingCount` nor `reviewCount` is a positive parsed count.
- The rating is outside its effective scale.

Scale checks default to 1–5 when `worstRating` or `bestRating` is omitted. Those scale fields appear in the output only when supplied as numeric values. Positive counts are emitted as integers. See [AggregateRating](/schema-reference#aggregaterating) for input fields.

HTML head metadata and JSON-LD use different sources: authored HTML title or description overrides do not automatically replace the Product object's name or description.

#### Offer objects

Each [variant](/schema-reference#productbusvariant) in a non-empty `variants` array becomes an Offer; otherwise, the product becomes a single Offer. A bundle's `bundleItems` neither creates component Offers nor otherwise changes generated JSON-LD. See [Product catalog modeling](/product-catalog-modeling#rendering-and-structured-data) for bundle checkout behavior.

Each Offer has `@type: "Offer"` and these fields when supplied:

- `sku`, `name`, `gtin`, `url`, and `options`.
- `image`: Resolved image URLs.
- `priceCurrency`: `price.currency`.
- `price`: `price.final`.
- `availability`: A schema.org URL, such as `"https://schema.org/InStock"`.
- `itemCondition`: A schema.org URL.

`shippingDetails` is emitted when [`shippingDimensions`](/schema-reference#shippingdimensions) supplies at least one valid measurement. This schema.org `OfferShippingDetails` object contains `weight` from `shippingDimensions.weight`, plus `height`, `width`, and `depth` from the corresponding numeric fields. Weight uses the codes above; dimension codes are `cm`→`CMT`, `mm`→`MMT`, and `in`→`INH`. Variant Offers inherit the parent's `shippingDimensions` only when they have no object of their own. This places shipping details on each variant Offer, where Google merchant listings expect them.

`priceSpecification` is added when currency is present, both parsed prices are non-zero, and final is lower than regular. Its price is numeric:

```json
{
  "@type": "UnitPriceSpecification",
  "priceType": "https://schema.org/ListPrice",
  "price": 99.99,
  "priceCurrency": "USD"
}
```

`custom` is included in variant Offers but excluded from simple-product Offers.

#### Custom override

A non-empty [`jsonld` field](/schema-reference#custom-json-ld-override) on the Product Bus entry replaces auto-generated JSON-LD. `jsonldExtensions` does not apply to this override.

#### JSON-LD extensions

Use `jsonldExtensions` to add or override generated properties without replacing the whole document. Extensions are shallow-merged after generation: matching properties are replaced, not recursively merged. Include any generated properties you still need inside a replacement object.

Product-level extensions affect the Product object; variant-level extensions affect the corresponding Offer.

```json
{
  "sku": "T1000",
  "name": "T1000 Blender",
  "jsonldExtensions": {
    "award": "Best Kitchen Appliance 2026",
    "aggregateRating": {
      "@type": "AggregateRating",
      "ratingValue": "4.8",
      "reviewCount": "312"
    }
  },
  "variants": [
    {
      "sku": "T1000-RED",
      "name": "T1000 Blender - Red",
      "jsonldExtensions": {
        "color": "Red"
      }
    }
  ]
}
```

The Product gains `award` and the supplied `aggregateRating`; the `T1000-RED` Offer gains `color`. Unrelated generated fields remain intact. The supplied rating object replaces any generated rating and bypasses its generation checks. Use the product's `aggregateRating` field for automatic conversion and validation.

**Simple products (no variants):** Product-level extensions do not affect the single Offer. To extend it, use the `jsonld` full override.

### HTML `<body>` content

#### Main product section

The main section includes:

- An `<h1>` containing `name`.
- Price display: `${final} (${regular})`, with regular struck through, when the parsed numeric final price is lower than the parsed numeric regular price; otherwise, `${final}` only. The renderer prefixes both values with a literal `$`, regardless of `price.currency`. If `price` is absent, no price is rendered.
- A media gallery with each image rendered as an optimized picture element, using its `url`, `label`, and `title` from `images`. If a media entry has `video`, a video link appears below its image.

Before rendering product and variant images, the pipeline incorporates each media entry's `filename`, when present: `./media_{hash}.{ext}` becomes `./media_{hash}/{filename}.{ext}`. See [ProductBusMedia](/schema-reference#productbusmedia) for filename requirements.

#### Product content section

A `<div>` container below the product name, price, and gallery renders the Product Bus `description`, followed by any authored AEM Edge Delivery content. HTML descriptions render as fragments; plain text is wrapped in `<p>`. This lets merchandising teams supplement product descriptions with rich editorial content. Authored AEM blocks render according to your project's block definitions.

#### Variants section

Each variant renders in a separate `<div class="section">` with its `name` in an `<h2>`, prices displayed as in the main section, optimized pictures when images are present, and [data attributes](#data-attributes) for JavaScript hydration.

### Data attributes

Variant sections expose these attributes so JavaScript can identify and manipulate variants without parsing JSON:

| Attribute | Source |
|-----------|--------|
| `data-sku` | Variant `sku` |
| `data-{option-id}` | One per entry in the variant's `options` array; the ID is slugified (lowercase, special characters removed), and the value is the option's `value`, e.g., `data-color="red"` or `data-size="large"` |
| `data-uid` | The last non-null option `uid` in the variant's `options` array; omitted if none is present |

### Custom fields

`custom` properties remain in Product Bus data and JSON-LD and are available for client-side rendering, but do not render in the HTML body by default.

See an [example of generated HTML for a product with variants](https://github.com/adobe-rnd/helix-product-pipeline/blob/main/test/fixtures/product/product-configurable.html).

## Dual content sources

The pipeline enriches commerce data with authored content from two sources.

### Product Bus (primary source)

The Product Bus supplies authoritative SKU, pricing, inventory, variants, options, and media assets.

### AEM Edge Delivery (enrichment source)

AEM Edge Delivery supplies rich content authored in Google Docs, Microsoft Word, SharePoint, or DA (Document Authoring): detailed descriptions, editorial content, marketing messaging, custom blocks, and metadata overrides.

### How it works

The pipeline requests authored HTML from the corresponding AEM Edge Delivery site at the product's original request path. A request for `/us/en/products/t1000-blender`, for example, checks that same path for authored content. It reads metadata from the HTML head and body content from the main element, not a `.plain.html` rendition.

For merge order, see [Product content section](#product-content-section) and [HTML head metadata](#html-head-metadata).

AEM Edge Delivery generates a page title and description when none is authored. To tell these apart from explicit values, the pipeline compares the page title with the page's headings, paragraphs, and block names, and compares the description with the excerpt generated from the first section paragraph that has at least 10 words or a word longer than 25 characters that does not start with `http`. This has two side effects:

- An explicit title is ignored when it matches a heading, paragraph, or block name on the page, or starts with one followed by a space. Matching ignores case. An explicit description identical to the generated excerpt is also ignored.
- If the excerpt's source paragraph contains an icon or a hard line break, the generated description is not recognized. It is treated as explicit and replaces the Product Bus description.

### Authoring product content

1. **Create a document** in your content source (Google Docs, Microsoft Word, or SharePoint) at the product's path. For `/us/en/products/t1000-blender`, create it at `us/en/products/t1000-blender` in your content folder.

2. **Write your content** using standard AEM Edge Delivery patterns: headings, paragraphs, images, tables, and project-defined blocks. To override product titles or descriptions, set explicit values in page or bulk metadata.

3. **Preview and publish** through the AEM Sidekick. Published content is automatically combined with product data in the [Product content section](#product-content-section).

### When to use authored content

Use it for:

- Rich formatting beyond the Product Bus `description` field.
- AEM blocks such as accordions, tabs, and carousels.
- Seasonal or campaign-specific messaging that changes independently of product data.
- Visually authored buying guides, size charts, or detailed specifications.

### Edge content redirects

When authored AEM Edge Delivery content returns a 301 with a new `Location`—for example, after a document move—the pipeline returns that redirect directly to the client. Authors can manage URL changes through standard AEM Edge Delivery redirect rules without changing Product Bus data.

### Edge content fallback

If the Product Bus returns 404 but authored content exists at the same path, the pipeline serves that HTML with status `200`. Category landing pages, promotional pages, and other non-product content can share your product URL space without a Product Bus entry.

Fallback HTML rewrites `/media_{hash}.{ext}` URLs to `/content-images/media_{hash}.{ext}` so images load from the authored-content source. This differs from the product-image filename transformation in [Main product section](#main-product-section).

## Catalog price rules

Time-limited, path-scoped catalog promotions affect HTML, JSON, product indexes, and merchant feeds at render time; they do not change stored prices. See [Promotions](/promotions) for the rule schema and management workflow.

### How rules are applied

Rules are enabled unless `enabled` is explicitly `false`. They apply within their optional `start`/`end` window, with both boundaries inclusive. Variant overrides follow the same enabled and time-window checks. Conditional promotions, such as minimum-subtotal offers, are excluded from rendering and evaluated at estimate and checkout time instead.

Application differs by output:

- **HTML and JSON:** A rule qualifies if it lowers the current product `price.final` or any active variant-specific price. Among qualifying rules for that product path, the lowest product-level rule price wins. Product and variant prices change only when the applicable price is lower than their current price. Variants without an active override inherit a lower parent rule price.
- **Product indexes:** Rules match the product path used as the entry's key, not a `path` property inside its data. The lowest active rule for that path lowers the flat `price` only when less than its current value.
- **Merchant feeds:** The lowest active rule for each product path supplies `g:sale_price` when lower than the feed's regular price, preserving `g:price`. If both boundaries are set, `g:sale_price_effective_date` contains the `start/end` interval. Variants use a lower active variant-specific price when applicable, otherwise a lower parent rule price. A variant rule's complete date interval takes precedence over the parent's interval. Feeds participate in price-rule cache invalidation alongside other affected outputs.

### Stage pricing

To preview rules before activating them, send `x-env: stage`. The pipeline loads staging rather than production rules; responses using stage pricing are not cached by the CDN.

## URL path structure

The pipeline loads products directly by their Product Bus URL paths, without product-path pattern configuration. Configure storefront routing separately through [AEM Network](/network#pattern-based-routing).

### How it works

For a request to `/us/en/products/t1000-blender`, the pipeline:

1. Receives the full URL path.
2. Loads the Product Bus entry at `/us/en/products/t1000-blender`.
3. Renders HTML with metadata and JSON-LD.

### Path organization

Choose a structure that suits your site, for example:

- Regional or locale paths: `/us/en/products/blender` or `/ca/fr/produits/melangeur`.
- Category paths: `/products/kitchen/blenders/blender-pro-500`.
- Flat paths: `/products/blender-pro-500`.

Set the structure when creating products through the Edge Commerce API: the product's `path` becomes its URL.

## Next steps

- [Product Indexing Guide](/indexing#product-indexing-configuration): Configure and optimize product indexes for search and feeds
- [AEM Network Configuration](/network#pattern-based-routing): Set up URL routing and backend configuration
- [Caching strategy](/caching): Cache TTLs, push invalidation, and update propagation
