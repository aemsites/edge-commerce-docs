---
editorial:
  audience: "Developers integrating coupon management and checkout with Edge Commerce"
  type: "reference"
  goal: "Look up the coupon type and code data models, validation order, error codes, stacking behavior, and usage tracking"
  success: "The reader can create a valid coupon type and code, predict the outcome for a submitted code, and explain how stacking and usage counting apply"
title: "Coupons guide"
description: "Coupon data model, validation, and redemption flows."
tags: "batch generation, tracking codes, stacking, multiple coupons, coupon status, usage tracking, cursor pagination, category eligibility, coupon validation, product list pricing, auto apply coupons, free shipping, coupon groups"
daPath: "/coupons"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.1"
    lastReviewedCommit: "5567aa8"
    lastContentCommit: "5567aa8"
migration:
  from: "helix-commerce-documentation/documentation/coupons.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# Coupons guide

Coupons apply code-based discounts at checkout. A _coupon type_ defines the discount and its eligibility rules. A _coupon code_ references that type and adds code-specific settings, such as an expiry or redemption limit. Customers can enter codes manually, or the storefront can submit them programmatically.

To manage coupon types and codes, use a bearer token with the required permission:

- `coupons:read`: List or retrieve types and codes.
- `coupons:write`: Create, update, delete, or batch-generate types or codes.

The token's organization and site must match `{org}` and `{site}` in the request URL. A mismatch returns HTTP 403 even if the token has the required permission. Superusers are exempt from the organization and site check. For a scoped request that returns 403, check both the token's permissions and its organization and site.

## Coupon types

A coupon type defines a percentage discount, a fixed discount, or product-list prices. It also defines eligibility, country restrictions, free shipping, and whether customers may enter its codes manually.

### Creating a coupon type

With `coupons:write` access to the target organization and site, send a type with a unique `id`, a `name`, and a discount definition:

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/coupons/types" \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "summer10",
    "name": "10% Off Summer",
    "discountType": "percentage",
    "discountValue": 10,
    "minimumOrderAmount": 25,
    "stackable": true,
    "allowManualEntry": true
  }'
```

A successful request returns HTTP 201 and the created type. HTTP 400 indicates invalid or conflicting fields; HTTP 409 indicates that the ID already exists.

Retrieve, update, or delete a type with `GET`, `PUT`, or `DELETE` at `/{org}/sites/{site}/coupons/types/{typeId}`. Deletion returns HTTP 409 while codes still reference the type.

### Coupon type schema

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique type identifier. Immutable after creation |
| `name` | string | Yes | Human-readable name used in the order discount breakdown |
| `discountType` | string | Conditional | `"percentage"` or `"fixed"`. Required unless `discountedProducts` is used |
| `discountValue` | number | No | Percentage, such as `10` for 10%, or fixed currency amount. Defaults to `0` for percentage and fixed types |
| `minimumOrderAmount` | number | No | Minimum whole-order post-promotion subtotal, including products outside the coupon's scope. Defaults to `0` |
| `maximumDiscountAmount` | number | No | Cap on a percentage discount. `null` means no cap |
| `freeShipping` | boolean | No | Grants free shipping in addition to any merchandise discount, subject to `includedShippingTypes` |
| `includedShippingTypes` | string[] | No | Shipping type identifiers eligible for free shipping. Only meaningful when `freeShipping` is `true` |
| `stackable` | boolean | No | Whether the coupon can combine with automatic cart rules. If a selected coupon sets this to `false`, all automatic cart rules are suppressed. Defaults to `true` |
| `includeStackableCouponTypes` | string[] | No | Type IDs permitted to combine with this type; see stacking behavior below |
| `groups` | string[] | No | Free-form labels that catalog promotions can allow or block. Entries are trimmed and de-duplicated on write |
| `excludeDiscountedProducts` | boolean | No | Excludes products already priced below their regular price. Defaults to `false` |
| `applyToSalePrice` | boolean | No | When `true`, calculates the coupon from the current sale price. When `false` (default), uses the lower of the sale price and the coupon-adjusted regular price |
| `discountedProducts` | array | Conditional | Product paths, optionally restricted by variant SKU, mapped to absolute final unit prices. Used instead of `discountType` and `discountValue` |
| `autoApply` | boolean | No | Signals storefront automatic application. The storefront must select eligible codes and submit them with `couponSource: "auto"`; the API does not select codes from this flag. Defaults to `false` |
| `allowManualEntry` | boolean | No | When `false`, rejects codes submitted with `couponSource: "manual"`. Defaults to `true` |
| `includedProducts` | array | No | Products eligible for the discount. Each entry is a path string or an object with `path` and optional `sku` |
| `excludedProducts` | array | No | Products excluded from the discount. Mutually exclusive with `includedProducts` |
| `includedCategories` | string[] | No | Category keys that make a product eligible, subject to product-level precedence |
| `excludedCategories` | string[] | No | Excludes items in these categories from the discount scope. May be combined with `includedCategories`, but a category cannot appear in both lists |
| `country` | string | No | Lowercase ISO 3166-1 alpha-2 code, such as `"us"`. Uppercase values are rejected. Restricts the coupon to a matching order country. Mutually exclusive with `countries` |
| `countries` | string[] | No | Lowercase ISO 3166-1 alpha-2 codes, such as `["us", "ca"]`. Uppercase values are rejected. Restricts the coupon to one of these order countries. Mutually exclusive with `country` |
| `locale` | string | No | Stored locale string, such as `"en-US"`. Not checked during coupon validation |
| `defaultUsageLimit` | number | No | Stored on the type but not inherited by codes. Set `usageLimit` on each code or batch request; otherwise it is `null` |
| `defaultUsesPerCode` | number | No | Stored on the type but not inherited by codes. Set `usesPerCustomer` on each code or batch request; otherwise it is `null` |
| `notes` | string | No | Internal notes. Not surfaced to customers |

### Grouping coupon types

Use groups to let catalog promotions allow or block coupon types by label rather than individual type ID. Group values are trimmed and de-duplicated on write. Sending a `groups` array replaces the stored list; sending `null` clears it.

Filter types by group when listing them:

```bash
curl "https://api.adobecommerce.live/{org}/sites/{site}/coupons/types?group=vip" \
  -H "Authorization: Bearer {your-api-key}"
```

The filter is trimmed and matched exactly, including case. A promotion that blocks a group prevents matching coupons from combining with that promotion's price. If all otherwise eligible lines are blocked and no compatible price yields savings, the coupon status is `rejected_not_combinable_with_promotion`.

### Category eligibility

Category conditions use the stored product entry associated with each cart line's product path, not category data supplied in the cart request. The estimate flow retrieves product data when category conditions require it. Category entries match product category keys exactly.

A matching product exclusion takes precedence, followed by a matching product inclusion. If neither matches, category exclusions take precedence over category inclusions. If no condition matches, the line is excluded when an include list is non-empty; otherwise it is included. However, when category conditions are configured and the product entry cannot be resolved, the line is excluded unless a product-level match has already decided eligibility.

### Discount calculation

For a `"percentage"` type, the gross discount is `(eligibleSubtotal × discountValue) / 100`, capped at `maximumDiscountAmount` when set. For a `"fixed"` type, it is the lesser of `discountValue` and the eligible subtotal. The amount is rounded to cents. Price comparisons and final line allocation can reduce the actual savings.

By default, `applyToSalePrice` is `false`. The API calculates the gross discount on the eligible regular-price subtotal and distributes it across eligible lines. Each line uses the lower of its current sale price and its coupon-adjusted regular price. A sale that is already cheaper receives no additional coupon discount. Set `applyToSalePrice` to `true` to calculate from post-promotion prices instead, subject to promotion compatibility.

When `excludeDiscountedProducts` is `true`, products already priced below their regular price are excluded. This takes precedence over `applyToSalePrice`.

A code's `discountOverride` replaces the type's `discountType` and `discountValue` for that code, without requiring a separate type.

### Product-list pricing

Use `discountedProducts` to set absolute final unit prices instead of a percentage or fixed discount:

```json
{
  "id": "bundle-prices",
  "name": "Bundle pricing",
  "discountedProducts": [
    { "path": "/us/en/products/blender", "price": "199.00" },
    { "path": "/us/en/products/blender", "sku": "BLENDER-RED", "price": "189.00" }
  ]
}
```

Each entry requires a product `path` and a non-negative price, supplied as a finite number or a decimal string such as `"19.99"`. An optional `sku` restricts the entry to one variant. A matching path-and-SKU entry takes precedence over a path-only entry, regardless of array order. The lower of the current post-promotion price and the coupon price wins.

`discountedProducts` cannot be combined with `discountType`, `discountValue`, enabled `applyToSalePrice` or `excludeDiscountedProducts`, or non-empty product/category scope fields. Codes for a product-list type cannot set `discountOverride`. Duplicate entries for the same path and SKU, or duplicate path-only entries, are rejected.

## Coupon codes

A code references a coupon type and tracks redemptions. Code-specific settings can override the discount or restrict usage and expiry.

### Creating a single code

Create the referenced type first, and use a token with `coupons:write` access to the target organization and site. Replace `{expiry-timestamp}` with a future ISO 8601 timestamp, or omit `expiresAt` for a code that does not expire.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/coupons" \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "code": "SUMMER10",
    "typeId": "summer10",
    "usageLimit": 500,
    "expiresAt": "{expiry-timestamp}"
  }'
```

HTTP 201 returns the created code. HTTP 400 indicates an invalid request or a missing referenced type; HTTP 409 indicates that the code already exists.

### Batch-generating codes

With an existing type and `coupons:write` access, generate up to 500 codes per request. Each generated code contains an uppercase prefix, a hyphen, and a random eight-character alphanumeric suffix. The prefix defaults to `CODE`.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/coupons/batch" \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "typeId": "summer10",
    "count": 200,
    "prefix": "SUM26",
    "usageLimit": 1,
    "expiresAt": "{expiry-timestamp}"
  }'
```

Replace `{expiry-timestamp}` as in the single-code example. A successful request returns HTTP 201 with `count: 200` and all generated codes. For example, a two-code response has this shape:

```json
{
  "count": 2,
  "codes": ["SUM26-A3B7CX9Z", "SUM26-Q1R4WE2P"]
}
```

### Coupon code schema

| Field | Type | Description |
|-------|------|-------------|
| `code` | string | Redemption code. Uppercase letters, digits, hyphens, and underscores; maximum 64 characters. Immutable after creation |
| `typeId` | string | Referenced coupon type ID. Immutable after creation |
| `discountOverride` | object | Optional `{ discountType, discountValue }` replacing the type's discount for this code |
| `usageLimit` | number | Total redemption limit checked during validation. `null` means unlimited; see usage tracking for concurrent checkouts |
| `usageCount` | number | Recorded redemption count. Managed by the system and not writable through the API |
| `usesPerCustomer` | number | Redemption limit per customer email address. `null` means no per-customer limit; see usage tracking for counting limitations |
| `expiresAt` | string | ISO 8601 timestamp. Validation rejects the code at or after this time. Omit for a code that never expires |
| `active` | boolean | When `false`, validation rejects the code |

### Listing codes

Use a token with `coupons:read` access to the target organization and site:

```bash
# List codes for the site
curl "https://api.adobecommerce.live/{org}/sites/{site}/coupons?limit=100" \
  -H "Authorization: Bearer {your-api-key}"

# Filter by type
curl "https://api.adobecommerce.live/{org}/sites/{site}/coupons?type=summer10" \
  -H "Authorization: Bearer {your-api-key}"

# Filter by active status
curl "https://api.adobecommerce.live/{org}/sites/{site}/coupons?active=true" \
  -H "Authorization: Bearer {your-api-key}"
```

The response contains code names in `codes` and a pagination `cursor`. The optional `limit` defaults to `100` and is clamped to `1`–`1000`. Active-status filtering can return fewer codes than the page limit, including an empty page. Continue passing the returned cursor as the next request's `cursor` query parameter until it is `null`.

### Code format and tracking suffixes

Stored codes contain uppercase letters, digits, hyphens, and underscores, up to 64 characters. Code creation and lookup normalize case: `save10` and `SAVE10` identify the same code.

Checkout inputs can include a tracking suffix after `+`. The suffix does not affect lookup and is not retained in the order's discount record: its discount ID contains the stored base code, such as `coupon:SAVE10`.

```text
SAVE10+FACEBOOK     → base code: SAVE10, suffix: FACEBOOK
SAVE10+EMAIL_JUN26  → base code: SAVE10, suffix: EMAIL_JUN26
```

## Applying coupons at checkout

Submit `couponCode` as one string or an array of up to five codes in an estimate request. Inputs are de-duplicated case-insensitively, retaining the first occurrence and its source. `couponSource` accepts one value for all codes or an index-aligned array:

```json
{
  "couponCode": ["SAVE10", "LOYALTY5"],
  "couponSource": ["manual", "auto"]
}
```

The API validates the codes and selects a compatible combination, subject to the site's maximum applicable coupon setting and the types' stacking rules. Selection uses best-effort merchandise-discount scoring, not a guarantee of greatest shopper savings. Free-shipping value is not scored. When no promotion blocks a candidate, scoring also excludes per-line balance clamping and line discount caps. Overlapping promotions are evaluated using a bounded search of compatible prices.

Scoring is independent of the order of distinct normalized candidates. Reordering duplicate inputs with different sources can change validation because the first source is retained. Price and order estimate responses report `couponStatus` for retained, normalized inputs: `applied`, `rejected_invalid`, `rejected_not_combinable`, or `rejected_not_combinable_with_promotion`.

A catalog promotion can block a coupon from combining with its price. The line keeps its lowest applicable promotion price, but the coupon may be calculated against another compatible promotion price or the non-promotional price. If every otherwise eligible line is promotion-blocked and no compatible price yields savings, the coupon is rejected with `ADOBE_COMMERCE_COUPON_NOT_COMBINABLE_WITH_PROMOTION`.

`couponSource: "auto"` identifies storefront programmatic application. It skips the manual-entry restriction but gives the coupon no selection preference over manual codes.

See [Estimates and cart totals](/estimates) for how coupons fit into estimate calculations. This example submits two codes for a shipping estimate:

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/estimate/shipping" \
  -H "Authorization: Bearer {your-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      { "sku": "BLENDER-RED", "path": "/us/en/products/blender-pro-500", "quantity": 1,
        "price": { "final": "29.99", "currency": "USD" } }
    ],
    "shipping": { "country": "US", "state": "CA" },
    "couponCode": ["SAVE10", "LOYALTY5"],
    "couponSource": ["manual", "auto"]
  }'
```

Use `"manual"` when a customer enters the code and `"auto"` when the storefront applies it programmatically. A type with `allowManualEntry: false` rejects codes submitted as `"manual"`.

### Validation sequence

The checks below run in order; a failure stops validation for that code. A failed single-string input returns HTTP 422, except in shipping estimates, which ignore failed codes. Array inputs allow other codes to be evaluated without failing the request.

| Check | Error code |
|-------|-----------|
| Tracking format: at most one `+`, followed by a non-empty suffix of letters, digits, hyphens, or underscores. Checkout parsing does not check base-code characters or length | `ADOBE_COMMERCE_COUPON_INVALID_FORMAT` |
| Code exists | `ADOBE_COMMERCE_COUPON_NOT_FOUND` |
| Code is active | `ADOBE_COMMERCE_COUPON_INACTIVE` |
| Code has not expired | `ADOBE_COMMERCE_COUPON_EXPIRED` |
| Total usage limit is not exhausted | `ADOBE_COMMERCE_COUPON_EXHAUSTED` |
| Referenced coupon type exists | `ADOBE_COMMERCE_COUPON_NOT_FOUND` |
| Type's country restriction is satisfied, when an order country is available | `ADOBE_COMMERCE_COUPON_COUNTRY_MISMATCH` |
| Whole-order post-promotion subtotal meets the minimum | `ADOBE_COMMERCE_COUPON_MINIMUM_NOT_MET` |
| Type permits manual entry, if submitted as manual | `ADOBE_COMMERCE_COUPON_MANUAL_ENTRY_REJECTED` |
| Per-customer limit is not exhausted, when an email is known | `ADOBE_COMMERCE_COUPON_EXHAUSTED` |
| At least one line has a positive eligible pricing base; product-list coupons require positive savings. Regular-price coupons can succeed with zero savings when the sale is cheaper, unless all eligible lines are promotion-blocked | `ADOBE_COMMERCE_COUPON_PRODUCT_NOT_ELIGIBLE` |

Outside shipping estimates, a single-code validation failure returns HTTP 422 with the message `"coupon not applicable"`. Use the `x-error-code` response header to distinguish the reasons programmatically; the customer-facing message does not disclose existence, expiry, or usage details.

For array inputs, price and order estimates report validation failures as `rejected_invalid` in `couponStatus`. A valid code omitted from the selected stacking combination is `rejected_not_combinable`. A code whose eligible lines are all promotion-blocked and yield no savings on a compatible price is `rejected_not_combinable_with_promotion`.

## Stacking behavior

`includeStackableCouponTypes` controls coupon-to-coupon stacking. Two types are compatible when either lists the other's ID. Every pair in the selected group must be compatible. The API uses the best-effort scoring described above to select a group up to the configured maximum number of applicable coupons. Automatic codes receive no preference over manual codes.

`stackable` controls interaction with automatic cart rules, not other coupons. If any selected coupon has `stackable: false`, all automatic cart rules are suppressed for that estimate. Otherwise, cart rules remain subject to their own eligibility and combination checks.

## Usage tracking

After successful payment, usage is incremented asynchronously for each coupon that contributed a positive allocated merchandise discount or free shipping applicable to the selected shipping method. A coupon consumes no usage only when its allocated merchandise discount is zero and it grants no applicable free shipping. Partial reductions from line balances or discount caps still consume usage when a positive discount remains.

Usage limits are checked during estimates and order previews, not reserved before payment. Concurrent checkouts can pass validation and bring the total count above `usageLimit`. Usage updates are best-effort and can fail after payment without changing the payment response.

Payment completion updates only the code's total count, not a per-email usage record, even when `usesPerCustomer` is set. Validation checks the per-email record when the customer's email is known, falling back to the authenticated user's email. Without an email, that check is skipped; order preview checks again when the email is available. Do not rely on payment completion to maintain a per-customer redemption count.

## Next steps

- [Promotions guide](/promotions): Configure automatic catalog and cart discounts
- [Rendering guide](/rendering-guide#catalog-price-rules): Understand promotion effects on rendered pages and indexes
- [API reference](/api-reference): Look up endpoint contracts

| Diagram |
| --- |
| ![An estimate receives a single code or an array of up to five codes. Inputs are normalized and deduplicated, keeping the first occurrence and its source. Each code is validated, then eligible lines and discounts are evaluated. A coupon failure follows request-specific handling: outside shipping, a single-string input returns HTTP 422 with coupon not applicable; array inputs continue with the remaining candidates and report rejected_invalid or rejected_not_combinable_with_promotion in price and order estimates; shipping estimates ignore failed codes even for single-string input. Remaining candidates proceed to compatible combination selection, subject to stacking rules and the site coupon limit. Selection uses best-effort merchandise-discount scoring, excludes free-shipping value, and does not guarantee maximum savings. Price and order estimates report applied or rejected_not_combinable for eligible candidates; promotion-blocked outcomes may be rejected_not_combinable_with_promotion. Shipping estimates return rates without couponStatus.](/docs/diagrams/coupon-processing-at-checkout-light-01e04f8c40a4e29cbc42723eae234a5bbef419e707e17efb46ff6ecab0f8b2a8.jpg) |
| ![An estimate receives a single code or an array of up to five codes. Inputs are normalized and deduplicated, keeping the first occurrence and its source. Each code is validated, then eligible lines and discounts are evaluated. A coupon failure follows request-specific handling: outside shipping, a single-string input returns HTTP 422 with coupon not applicable; array inputs continue with the remaining candidates and report rejected_invalid or rejected_not_combinable_with_promotion in price and order estimates; shipping estimates ignore failed codes even for single-string input. Remaining candidates proceed to compatible combination selection, subject to stacking rules and the site coupon limit. Selection uses best-effort merchandise-discount scoring, excludes free-shipping value, and does not guarantee maximum savings. Price and order estimates report applied or rejected_not_combinable for eligible candidates; promotion-blocked outcomes may be rejected_not_combinable_with_promotion. Shipping estimates return rates without couponStatus.](/docs/diagrams/coupon-processing-at-checkout-dark-401359f2c3333c5e5182a34fc19383933719df9fcd64932fadb6e8f8710800bc.jpg) |

Coupon-level flow after estimate request validation. A failure stops checks for that code; arrays and shipping estimates can continue with other candidates. Price and order estimates expose couponStatus; shipping estimates do not. Detailed checks and error codes remain in the validation table.
