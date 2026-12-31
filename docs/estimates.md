---
editorial:
  audience: "Storefront developers building cart and checkout totals"
  type: "reference"
  goal: "Choose the correct estimate endpoint for a cart screen and look up its request fields, response fields, discount order, and difference from order preview"
  success: "The reader can pick tax, shipping, price, or order for a screen, send a valid request, and say which totals include catalog promotions and coupons and why preview is still required before order creation"
title: "Estimates and cart totals"
description: "Choose the right estimate endpoint for tax, shipping, promotions, coupons, and cart totals."
tags: "estimate tokens, bundles, order preview, stacking, discount allocation, free shipping, conditional tax rules, recaptcha, multiple coupons, coupon status, discount caps, price consistency, simulated pricing, simulateDate, gift with purchase, coupon promotion scope"
daPath: "/estimates"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.11"
    lastReviewedCommit: "21053bc"
    lastContentCommit: "21053bc"
---

# Estimates and cart totals

Estimate endpoints help storefronts show cart totals before an order is created. They are designed for interactive checkout screens where the shopper is still changing products, quantities, address details, shipping method, or coupon codes. Use [Places and address validation](/places) when the storefront needs address autocomplete or postal address validation before estimating shipping and tax.

Estimates do not create an order and do not lock the final total. Use [Order preview](/orders/lifecycle#preview-the-selected-order) when the shopper is ready to place the order and you need an [`estimateToken`](/orders/lifecycle#estimate-tokens).

## Which estimate endpoint to call

All estimate endpoints use:

```text
POST /{org}/sites/{site}/estimate/{estimateType}
```

Price, shipping, and order estimates accept the optional `simulateDate` query parameter on enabled non-production sites. Pass an ISO 8601 date or date-time value. Values without a timezone are interpreted as UTC, and timezone offsets are normalized to UTC. The simulated time determines which catalog promotion windows are active; promotion start and end times are inclusive. Tax estimates ignore this parameter.

When `simulateDate` is used, the response includes the normalized simulation time in the `simulatedAt` JSON response field when available. Estimate responses do not set the `x-simulated-at` header. For example:

```bash
curl -X POST \
  "https://api.adobecommerce.live/{org}/sites/{site}/estimate/price?simulateDate=2026-12-01T12:00:00Z" \
  -H "Content-Type: application/json" \
  -d '{
    "country": "US",
    "items": [
      {
        "sku": "BLENDER-RED",
        "path": "/us/en/products/blender-pro-500",
        "quantity": 1,
        "price": { "final": "99.99", "currency": "USD" }
      }
    ]
  }'
```

Simulating a date can change the catalog-promotion price and therefore `subtotal`. Catalog-promotion savings are not included in `discountTotal` or `orderDiscountTotal`; those totals contain coupon and automatic cart-rule discounts only.

| Estimate type | Call when | Main response |
|---------------|-----------|---------------|
| `tax` | You only need a tax rate for a country/state address | `tax` |
| `shipping` | The shopper enters or changes a shipping address | `rates` and method-level free-shipping effects |
| `price` | The shopper changes products, quantities, or coupon code | discounts, free shipping flag, line-item discount attribution, free-item grants |
| `order` | You need full cart totals across one or more shipping methods | `shippingMethods` with rate, tax, and total per method |

For final checkout submission, use `POST /orders/preview`, not `/estimate/order`.

## Estimate vs order preview

| Capability | `/estimate/*` | `/orders/preview` |
|------------|---------------|-------------------|
| Used while cart is changing | Yes | No, use after the shopper selects the final shipping method |
| Creates an order | No | No |
| Returns `estimateToken` | No | Yes |
| Validates final selected shipping method | Only for estimate context | Yes |
| Used by order creation | No | Yes, through `estimateToken` |
| Can be reCAPTCHA-gated | No | Yes, for guests and signed-in shoppers when enabled; [bypass rules apply](/checkout/recaptcha#protected-endpoints) |

Use estimates for cart UX. Use preview for commitment.

## Common request fields

Estimate request shapes vary by type, but these fields are common across shipping, price, and order estimates:

| Field | Description |
|-------|-------------|
| `country` | Store country as an ISO 3166-1 alpha-2 code. Can fall back to `shipping.country` |
| `locale` | Optional BCP-47 locale used for localized shipping method labels |
| `shipping` | Partial shipping address. `country`, `state`, and sometimes `zip` are enough for estimates |
| `items` | Cart line items with SKU, path, price, optional shipping dimensions, and a whole-number quantity from 1 to 1000 |
| `customer.email` | Optional. Used when coupon rules depend on customer usage limits |
| `couponCode` | Optional coupon code or array of up to five coupon codes |
| `couponSource` | Optional coupon source, or an array aligned with `couponCode`, such as `manual` or `auto` |

The `order` estimate also accepts checkout context used by tax configuration:

| Field | Description |
|-------|-------------|
| `paymentMethod` | Optional payment method identifier, such as `apple-pay` |
| `checkoutFlow` | Optional flow type: `standard` or `express` |
| `entryPoint` | Optional place where checkout started: `cart`, `checkout`, or `pdp` |

Pass the same checkout context to order preview and order creation. The values can affect configured [Avalara tax rules](/checkout/tax/avalara#conditional-tax-rules) and are bound into the estimate token returned by preview.

When multiple coupon codes are submitted, the API validates each code and makes a best-effort selection within the site's configured `coupons.maxApplicableCoupons` limit and coupon stacking rules. Selection does not guarantee the lowest price across overlapping promotions. The request accepts no more than five codes. Price and order estimate responses include `couponStatus` for each submitted code, with `applied`, `rejected_invalid`, `rejected_not_combinable`, or `rejected_not_combinable_with_promotion` status. A coupon with source `auto` is not preferred over competing manual coupons; it only identifies a storefront automatic flow. Coupon status is not returned by the shipping estimate.

## Tax estimate

Use `tax` when you only need the tax rate for a country and state.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/estimate/tax" \
  -H "Content-Type: application/json" \
  -d '{
    "country": "US",
    "shipping": {
      "state": "CA"
    }
  }'
```

Example response:

```json
{
  "tax": {
    "id": "CA",
    "rate": 7.25
  }
}
```

If no matching tax row is available, `tax` can be `null`.

## Shipping estimate

Use `shipping` when the shopper enters or changes a shipping address. The response returns available rates. Free-shipping coupon or cart-rule effects can zero out the returned rate for eligible methods.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/estimate/shipping" \
  -H "Content-Type: application/json" \
  -d '{
    "country": "US",
    "locale": "en-US",
    "shipping": {
      "country": "US",
      "state": "CA",
      "zip": "94105"
    },
    "items": [
      {
        "sku": "BLENDER-RED",
        "path": "/us/en/products/blender-pro-500",
        "quantity": 1,
        "price": { "final": "99.99", "currency": "USD" }
      }
    ],
    "couponCode": "FREESHIP",
    "couponSource": "manual"
  }'
```

Example response:

```json
{
  "rates": [
    {
      "id": "standard-us",
      "label": "Standard shipping",
      "rate": "0.00",
      "currency": "USD"
    },
    {
      "id": "express-us",
      "label": "Express shipping",
      "rate": "19.95",
      "currency": "USD"
    }
  ],
  "discounts": [
    {
      "id": "coupon:FREESHIP",
      "name": "Free shipping",
      "type": "free_shipping",
      "amount": 0,
      "freeShipping": true,
      "source": "coupon"
    }
  ]
}
```

Shipping estimates are intentionally tolerant of invalid coupons. If a coupon fails validation, the shipping estimate ignores it and returns base shipping rates. Coupon validity is enforced by `price`, `order`, and `orders/preview`.

## Price estimate

Use `price` when the shopper changes products, quantities, or coupon code and you need product-level discounts, automatic cart rules, coupon effects, or free-item grants from qualifying conditional promotions.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/estimate/price" \
  -H "Content-Type: application/json" \
  -d '{
    "country": "US",
    "customer": { "email": "jane@example.com" },
    "items": [
      {
        "sku": "BLENDER-RED",
        "path": "/us/en/products/blender-pro-500",
        "quantity": 1,
        "price": { "final": "99.99", "regular": "129.99", "currency": "USD" }
      }
    ],
    "couponCode": "SAVE10",
    "couponSource": "manual"
  }'
```

Example response:

```json
{
  "subtotal": 99.99,
  "discounts": [
    {
      "id": "coupon:SAVE10",
      "name": "Save 10",
      "type": "fixed",
      "amount": 10,
      "source": "coupon"
    }
  ],
  "orderDiscountTotal": 10,
  "freeShipping": false,
  "lineItems": [
    {
      "sku": "BLENDER-RED",
      "path": "/us/en/products/blender-pro-500",
      "quantity": 1,
      "price": { "final": "99.99", "regular": "129.99", "currency": "USD" },
      "discounts": [
        { "id": "coupon:SAVE10", "amount": 10 }
      ]
    }
  ]
}
```

`price` applies catalog promotions first, validates coupons, applies coupon stacking rules, and then applies automatic cart rules. Coupon pricing depends on the coupon type: by default, the API compares the existing sale price with the coupon-adjusted regular price and keeps the lower value. Coupon types with `applyToSalePrice: true` calculate their discount from the post-promotion price instead. Product-list coupons compare each configured absolute price with the current line-item price.

Catalog-promotion savings are already reflected in `subtotal`. Subtract `orderDiscountTotal` separately from `subtotal` for allocated coupon and automatic cart-rule discounts; do not subtract catalog-promotion discounts again. Conditional promotions can grant free items when paid lines in their configured scope meet the promotion's conditions.

## Order estimate

Use `order` when you need full totals that include shipping, tax, discounts, and one or more shipping methods. This is useful for final review screens before the shopper commits, wallet address callbacks, or UI that compares shipping methods with complete totals.

Without `shippingMethod.id`, `order` returns totals for all matching shipping methods:

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/estimate/order" \
  -H "Content-Type: application/json" \
  -d '{
    "country": "US",
    "locale": "en-US",
    "shipping": {
      "country": "US",
      "state": "CA",
      "zip": "94105"
    },
    "items": [
      {
        "sku": "BLENDER-RED",
        "path": "/us/en/products/blender-pro-500",
        "quantity": 1,
        "price": { "final": "99.99", "currency": "USD" }
      }
    ],
    "couponCode": "SAVE10",
    "couponSource": "manual",
    "paymentMethod": "apple-pay",
    "checkoutFlow": "express",
    "entryPoint": "cart"
  }'
```

Example response:

```json
{
  "subtotal": "99.99",
  "discountTotal": "10.00",
  "discounts": [
    {
      "id": "coupon:SAVE10",
      "name": "Save 10",
      "type": "fixed",
      "amount": 10,
      "source": "coupon"
    }
  ],
  "taxRate": 7.25,
  "shippingMethods": [
    {
      "id": "standard-us",
      "label": "Standard shipping",
      "rate": "8.95",
      "taxAmount": "6.52",
      "total": "105.46"
    },
    {
      "id": "express-us",
      "label": "Express shipping",
      "rate": "19.95",
      "taxAmount": "6.52",
      "total": "116.46"
    }
  ]
}
```

With `shippingMethod.id`, `order` returns a single matching method:

```json
{
  "shippingMethod": { "id": "express-us" }
}
```

If the requested method does not match any available rate, `shippingMethods` is an empty array.

For each shipping method, the estimate allocates approved coupon and automatic cash discounts to eligible lines without exceeding the lines' post-promotion balances. A configured coupon discount cap can further limit coupon-sourced discounts on each line without limiting catalog promotions or automatic pricing rules. Tax is then calculated separately using that method's discount-reduced merchandise and effective shipping amount. As a result, methods can have different tax amounts when their discounts or effective shipping charges differ. Catalog-promotion savings are already reflected in `subtotal` and are excluded from `discountTotal`.

When the shopper selects a final method and submits checkout, `/orders/preview` recomputes the committed selected-method total and returns the `estimateToken` used by order creation.

## How discounts are applied

Estimate totals use this order of operations:

1. Load catalog promotions and automatic cart rules for the country.
2. Apply catalog promotion price overrides to line items.
3. Validate coupon code, source, country, eligibility, usage limits, and minimum order amount when applicable.
4. Calculate the coupon from regular or post-promotion prices according to its `applyToSalePrice` setting, or apply absolute prices from `discountedProducts`.
5. Apply coupon stacking rules. Non-stackable coupons suppress automatic cart rules.
6. Apply automatic cart rules, including method-scoped free shipping.
7. Attribute order-level cash discounts back to eligible line items where applicable.
8. Evaluate conditional promotions that grant free items.

Approved coupon and automatic cash discounts are allocated per line after promotions are applied. Each allocation is limited by the line's remaining post-promotion balance, so a discount cannot make a line negative or overflow onto an ineligible line. A configured per-line coupon cap limits the combined coupon-sourced discount on each line to the configured percentage of its pre-coupon subtotal. Coupon-scoped discounts use their eligible lines first; cart-wide discounts use the remaining merchandise balances.

A catalog promotion can restrict which coupon prices may be combined with the line it prices. The charged line price remains the lowest active promotion price, while a coupon can be computed on another compatible active promotion price or on the line's non-promotional price. The coupon contributes only the savings beyond the charged price, so the line price and promotion attribution do not change. When every otherwise eligible line is priced by a promotion that blocks the coupon and the coupon saves nothing on another compatible price, price and order estimates reject a single coupon with `ADOBE_COMMERCE_COUPON_NOT_COMBINABLE_WITH_PROMOTION`; for an array of coupon codes, the code receives `rejected_not_combinable_with_promotion`. Shipping estimates ignore this validation.

See [Promotions](/promotions) and [Coupons](/coupons) for rule configuration and coupon behavior.

## Relationship to tax providers

Tax estimates read configured country/state tax rates directly. Order estimates use the configured tax provider chain and can use [Avalara](/checkout/tax/avalara) when configured. Conditional tax rules can select provider-backed or rate-based tax using the order estimate's `paymentMethod`, `checkoutFlow`, and `entryPoint`. If the configured provider is unavailable or not configured for the request, the API can fall back to rate-based tax configuration when available.

`/orders/preview` performs the final selected-method tax calculation for order creation.

## Relationship to order preview

Use `/orders/preview` after estimates, when the shopper has selected the final shipping method and is ready to place the order.

Preview differs from estimates because it:

- Requires `shippingMethod.id`.
- Validates item prices against product data.
- Validates item country availability.
- Checks every item's currency against its catalog currency and requires all items to use one currency, including free ($0) items. This check applies even when `experimentalFlags.disablePriceConsistency` disables price-consistency rejection.
- Computes the committed tax, shipping, and discount result.
- Returns an [`estimateToken`](/orders/lifecycle#estimate-tokens).

Preview accepts an item's authoritative stored catalog price or its active catalog-promotion price. For a `details.field: "price"` failure, the consistency response includes the effective price the client should use in `details.actualPrice`. For a bundle parent accepted at a promotional price, preview apportions that price across `bundleItems` in proportion to their stored prices so component prices sum to the parent price.

Rejected previews use structured 400 responses. Common codes include `ADOBE_COMMERCE_VALIDATION_FAILED` with field-level `errors`, `ADOBE_COMMERCE_REFERENCED_NOT_FOUND` with the missing `path` or `sku`, and `ADOBE_COMMERCE_CONSISTENCY_MISMATCH` with a `details.field` such as `price`, `currency`, `bundle_price`, or `bundle_variant`.

For currency validation, omitted `price.currency` defaults to `USD`; comparisons are case-insensitive. A variant without a catalog currency inherits its parent product's currency. Items with no catalog currency are still checked against the other items. A `currency` mismatch includes `sku`, `submittedCurrency`, and `actualCurrency` in `details`, with both currencies uppercase. `actualCurrency` is the catalog currency, or the first item's currency when items differ. For paid items, a currency mismatch can instead be reported as `price`. Correct the item currencies and retry preview. Order creation requires an estimate token and repeats currency validation after verifying it; requests without a token are rejected before currency validation.

Preview responses also include server-calculated discount allocations on `lineItems`. The signed `estimateToken` carries these allocations as sparse `lineItemDiscounts` data so order creation can persist the verified values rather than relying on client-supplied line discounts. For bundle products, each parent discount is distributed proportionally across the bundle components using their effective extended prices.

Parent and component allocations are alternate, non-additive views of the same discount. Use the parent allocation when calculating a parent line total, or use the component allocations when calculating component line totals; never subtract both levels.

See [Order lifecycle](/orders/lifecycle) for the full checkout sequence.

## Next steps

- [Order lifecycle](/orders/lifecycle): Understand how estimates lead into preview and order creation
- [Places and address validation](/places): Autocomplete and validate addresses before estimates
- [Coupons](/coupons): Configure coupon types and codes
- [Promotions](/promotions): Configure catalog promotions and cart rules
- [Avalara tax](/checkout/tax/avalara): Configure tax provider credentials
- [API reference](/api-reference): Complete endpoint details