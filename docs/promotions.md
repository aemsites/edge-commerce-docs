---
editorial:
  audience: "Developers integrating pricing and promotion rules with Edge Commerce"
  type: "reference"
  goal: "Look up the catalog promotion and cart rule data models and the rules for which promotion applies, how rules stack, and how they combine with coupons during estimates"
  success: "The reader can write a valid catalog promotion or cart rule, state when and where it is active, and predict its interaction with coupons and conditional free-item grants"
title: "Promotions guide"
description: "Promotion models for catalog, cart, and conditional discounts."
tags: "stacking, rule priority, catalog price rules, free shipping, stage pricing, discount allocation, coupon scope, gift with purchase, simulated pricing, product scope, category scope, disqualifying conditions"
daPath: "/promotions"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "6eb5029"
  helix-product-pipeline:
    version: "v2.9.1"
    lastReviewedCommit: "893adf9"
    lastContentCommit: "893adf9"
migration:
  from: "helix-commerce-documentation/documentation/promotions.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Promotions guide

Edge Commerce has two promotion layers, both managed through the Edge Commerce API:

- **Catalog promotions** lower displayed product prices at render time. Promotions with conditions are evaluated at cart/estimate time instead.
- **Cart rules** apply automatic discounts during estimates, based on the cart's contents or value.

Both layers are evaluated against the customer's shopping context during the purchase flow.

## Catalog promotions

Catalog promotions group product-level price overrides into named campaigns. Each campaign is a _promotion_ containing _rules_; each rule targets a product path and specifies a discounted price. When the pipeline serves a product page, JSON response, or product index, it evaluates the site's active catalog promotions and applies the best matching rule to `price.final`. These render-time overrides do not change stored product prices.

### Creating and updating catalog promotions

Catalog promotions are stored as one document per site. Each write replaces the entire document. When currently effective pricing changes, a cache purge is requested after the response. The purge is best-effort; if it fails, cached prices can remain until normal cache expiration. Changes only to coupon scope do not trigger a purge. Both reads and writes require authentication.

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/price-rules/catalog" \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "promotions": [
      {
        "id": "summer-sale",
        "name": "Summer Sale 2026",
        "rules": [
          {
            "path": "/us/en/products/blender-pro-500",
            "price": "29.99",
            "start": "2026-06-01T00:00:00Z",
            "end": "2026-08-31T23:59:59Z"
          }
        ]
      }
    ]
  }'
```

Use `GET` on the same endpoint to read the current catalog promotions.

### Promotion schema

The request body is a `CatalogPriceRules` object with a single `promotions` array. Each element is a `CatalogPromotion`:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique promotion identifier |
| `name` | string | Yes | Human-readable promotion name |
| `rules` | array | No | Price override rules (see below) |
| `country` | string | No | ISO 3166-1 alpha-2 country code. When set, the promotion applies only to requests from that country |
| `locale` | string | No | Locale string (e.g., `"en-US"`). When set, limits the promotion to that locale |
| `conditions` | object | No | Marks a conditional promotion evaluated at cart time rather than render time (see [Conditional promotions](#conditional-promotions)) |
| `includedCouponTypes` | string[] | No | Coupon type IDs allowed on lines priced by this promotion |
| `excludedCouponTypes` | string[] | No | Coupon type IDs blocked on lines priced by this promotion |
| `includedCouponGroups` | string[] | No | Coupon type groups allowed on lines priced by this promotion |
| `excludedCouponGroups` | string[] | No | Coupon type groups blocked on lines priced by this promotion |

Coupon scope fields determine whether a coupon may combine with the promotion's price. Precedence is: excluded coupon types, included types, excluded groups, then included groups. If an included type or group list is set, types not explicitly included are blocked. Without scope fields, coupons are allowed. For price selection when promotions overlap, see [How promotions apply during the purchase flow](#how-promotions-apply-during-the-purchase-flow).

Each `CatalogPriceRule` within `rules`:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `path` | string | Yes | Product URL path this rule applies to (e.g., `"/us/en/products/blender-pro-500"`) |
| `price` | string | Yes | Discounted price to use when this rule is active |
| `enabled` | boolean | No | Whether the rule can apply. Defaults to enabled; set to `false` to disable the rule |
| `start` | string | No | ISO 8601 timestamp. Rule is inactive before this time |
| `end` | string | No | ISO 8601 timestamp. Rule is inactive after this time |
| `variants` | object | No | Per-SKU price overrides. Keys are variant SKUs; values are `VariantPriceRule` objects (see below) |

Each `VariantPriceRule` within `variants`:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `sku` | string | Yes | Variant SKU |
| `price` | string | Yes | Discounted price for this variant |
| `enabled` | boolean | No | Whether the variant rule can apply. Defaults to enabled; set to `false` to disable the variant rule |
| `start` | string | No | ISO 8601 timestamp. Variant rule is inactive before this time |
| `end` | string | No | ISO 8601 timestamp. Variant rule is inactive after this time |

### How rules are selected and applied

The pipeline selects the best active rule for a product path across all promotions. A rule qualifies if either:

- Its price is lower than the product's current `price.final`.
- Any active variant-specific price is lower than the corresponding variant's current price.

Among qualifying rules, the one with the lowest product-level price wins. Variants with no active override in `rule.variants` inherit the parent product's rule price if it is lower than their current price.

A rule is active when it is enabled and the current time is within its optional `start`/`end` window. Rules are enabled unless `enabled` is explicitly `false`; rules with no time boundaries are always active when enabled. The same activation rules apply to variant-specific overrides. See [Date-limited promotions](#date-limited-promotions) for timestamp requirements and boundary behavior.

### Date-limited promotions

Rules with `start` and `end` timestamps activate and expire automatically. The pipeline checks the window at request time: a rule is never applied before its start or after its end. Both boundaries are inclusive, so an enabled rule applies at the exact `start` timestamp through the exact `end` timestamp.

Timestamps must include an explicit timezone offset; bare datetimes are not accepted. Coordinated Universal Time (UTC), written as `Z`, is recommended because rule windows are evaluated against the server's UTC clock. For a local business time, use the corresponding UTC offset. For example, `2026-06-01T08:00:00-05:00` is 8 AM US Central Daylight Time.

```json
{
  "id": "holiday-flash",
  "name": "Holiday Flash Sale",
  "rules": [
    {
      "path": "/us/en/products/espresso-machine",
      "price": "199.99",
      "start": "2026-12-24T08:00:00Z",
      "end": "2026-12-26T08:00:00Z"
    }
  ]
}
```

### Country-scoped promotions

A promotion's `country` must match the request's resolved country. Requests without a country header do not match country-scoped promotions. Multiple country-specific promotions can coexist with global promotions.

```json
{
  "promotions": [
    {
      "id": "us-sale",
      "name": "US Summer Sale",
      "country": "US",
      "rules": [...]
    },
    {
      "id": "global-clearance",
      "name": "Global Clearance",
      "rules": [...]
    }
  ]
}
```

### Previewing promotions

To preview catalog promotions before activating them in production, send the `x-env: stage` request header to the pipeline. It loads promotions from a separate staging store and returns adjusted prices without caching the response. Production traffic is unaffected.

In non-production environments, you can also use the `simulateDate` query parameter when time travel is enabled in the site configuration. This evaluates scheduled promotions and coupon expiry at the supplied time and returns that time as `simulatedAt`.

## Conditional promotions

A catalog promotion with a `conditions` object is evaluated at cart/estimate time, not at render time. A typical use is granting a free product when the cart meets a spending threshold. See [Estimates and cart totals](/estimates) for estimate-time discount behavior.

```json
{
  "id": "spend-100-get-item",
  "name": "Free item with $100 order",
  "conditions": {
    "minimumSubtotal": 100
  },
  "rules": [
    {
      "path": "/us/en/products/free-gift",
      "price": "0.00"
    }
  ]
}
```

Conditional promotions can include or exclude products and categories when determining qualification. Product scope takes precedence over category scope; exclusions take precedence within each scope level. Separately, disqualifying product or category conditions prevent the promotion from applying if any paid cart line matches them.

A paid line must have both a submitted price greater than zero and a positive post-promotion line subtotal. Free-item lines do not count toward qualification and cannot qualify or disqualify a promotion. A promotion qualifies only when at least one paid line is in scope and those lines' subtotal meets `minimumSubtotal`. The threshold applies to the scoped subtotal, not the full cart subtotal.

Only active rules produce grants. Rules are enabled unless `enabled` is explicitly `false`, and their `start` and `end` timestamps are inclusive. When `minimumSubtotal` is set, a qualifying free-item grant includes it so the storefront can show the grant's threshold in the discount breakdown.

## Cart rules

Cart rules automatically reduce the cart total at estimate time based on the cart's contents or value, without changing stored product data. Catalog promotions instead supply product-level price overrides, as described above; they do not lower stored product prices.

### Creating and updating cart rules

Cart rules are stored as an array. Each write replaces the entire array.

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/price-rules/cart" \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "id": "free-shipping-50",
      "name": "Free shipping on orders over $50",
      "priority": 10,
      "conditions": {
        "minimumSubtotal": 50
      },
      "actions": {
        "freeShipping": true
      },
      "stackable": true,
      "incompatibleTypes": []
    }
  ]'
```

Use `GET` on the same endpoint to read cart rules. Authenticated reads return all rules. Unauthenticated reads with `?active=true` return only currently active and enabled rules, allowing storefronts to display promotion banners without API credentials.

```bash
# Public read — returns active and enabled rules only
curl "https://api.adobecommerce.live/{org}/sites/{site}/price-rules/cart?active=true"
```

### Cart rule schema

Each object in the array is a `CartPriceRule`:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique rule identifier |
| `name` | string | Yes | Display name shown in the discount breakdown |
| `priority` | integer | Yes | Evaluation order. Lower numbers are evaluated first |
| `enabled` | boolean | No | Whether the rule can apply. Defaults to enabled; set to `false` to disable the rule |
| `conditions` | object | Yes | Conditions that must be met for the rule to apply (see below) |
| `actions` | object | Yes | Discount to apply when conditions are met (see below) |
| `stackable` | boolean | No | Whether this rule can apply alongside other discounts (default `true`) |
| `incompatibleTypes` | string[] | No | Coupon type IDs that suppress this rule when active |
| `country` | string | No | ISO 3166-1 alpha-2 code. Rule applies only when the order country matches |
| `locale` | string | No | Locale string. Rule applies only when the request locale matches |
| `start` | string | No | ISO 8601 timestamp. Rule is inactive before this time |
| `end` | string | No | ISO 8601 timestamp. Rule is inactive after this time |

**Conditions** (`conditions` object; at least one condition is required):

| Field | Type | Description |
|-------|------|-------------|
| `minimumSubtotal` | number | Cart subtotal must meet or exceed this amount |
| `requiredProducts` | array | One or more product paths or `{ path, sku }` objects that must be in the cart |
| `excludedProducts` | array | Products that must not be in the cart |
| `requiredCategories` | string[] | Category identifiers that must be present in the cart |
| `excludedCategories` | string[] | Category identifiers that must not be present in the cart |

**Actions** (`actions` object; at least one action is required):

| Field | Type | Description |
|-------|------|-------------|
| `percentOff` | number | Percentage discount applied to the eligible subtotal |
| `fixedOff` | number | Fixed amount deducted from the eligible subtotal |
| `freeShipping` | boolean | Removes shipping charges when `true` |
| `includedShippingTypes` | string[] | When set with `freeShipping`, limits free shipping to specific shipping type identifiers |

### Stacking and priority

Qualifying, enabled cart rules are evaluated in ascending priority order: lower numbers first. If all qualifying rules are stackable, they all apply. If any qualifying rule is non-stackable, only the non-stackable rule with the highest calculated discount value applies, suppressing all other cart rules. Free shipping is valued at the shipping method's rate for this comparison.

A cart rule is suppressed when an active coupon's type ID appears in its `incompatibleTypes` array. A non-stackable coupon suppresses all cart rules, regardless of `incompatibleTypes`.

## How promotions apply during the purchase flow

The estimate endpoint applies discount layers in this order:

1. **Catalog promotions:** Overrides lower per-item prices. These savings are already included in the subtotal and are not counted again in the additional discount total.
2. **Coupons:** Codes are validated and the best applicable combination is selected. Minimum-order checks use the post-promotion subtotal. Depending on the coupon type, the API compares the coupon-adjusted regular price with the active sale price, applies the coupon to the sale price, or uses absolute product-list prices.
3. **Cart rules:** Rules are evaluated using the [stacking and priority rules](#stacking-and-priority), including coupon suppression. The remaining qualifying rules are applied, and the full discount breakdown is returned to the client.

When catalog promotions overlap, the cheapest combination wins. The line's lowest active promotion price remains charged, but a coupon may be calculated against another active promotion price that allows it or the line's non-promotional price. The coupon contributes only savings beyond the line's charged price.

A promotion's [coupon scope](#promotion-schema) can prevent a coupon from combining with its price. If every otherwise eligible line is blocked and the coupon saves nothing on another available price, the coupon is rejected as not combinable with the promotion.

## Next steps

- [Coupons guide](/coupons): Create and manage coupon codes that customers enter at checkout
- [Rendering guide](/rendering-guide#catalog-price-rules): How catalog promotions affect rendered product pages and indexes
- [API reference](/api-reference): Complete API endpoint reference