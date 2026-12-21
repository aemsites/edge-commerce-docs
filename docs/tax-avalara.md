---
editorial:
  audience: "Developers and site administrators enabling Avalara tax calculation"
  type: "how-to"
  goal: "Write the Avalara configuration, define any conditional tax rules, and confirm that order estimates use provider tax rather than the table-based fallback"
  prerequisites: "An admin session that can write secrets for the org and site, the Avalara account number, license key, company code and service URL, a ship-from address, and a storefront that sends paymentMethod, checkoutFlow and entryPoint when rules depend on them"
  success: "The secrets write returns 204 and an order estimate for a taxable address returns tax that matches an Avalara result for the same cart and addresses"
title: "Avalara tax"
description: "Configuration schema for the Avalara AvaTax tax provider."
tags: "conditional tax rules, sandbox mode, checkout, estimates"
daPath: "/checkout/tax/avalara"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.4"
    lastReviewedCommit: "4ebe8e1"
    lastContentCommit: "4ebe8e1"
---

# Avalara tax

Avalara AvaTax calculates tax in real time during estimates and order preview. When configured, the Edge Commerce API sends the cart, ship-to address, and ship-from address to Avalara and uses the returned tax in the order estimate. When Avalara is not configured or unavailable, tax falls back to the merchant's table-based rules. See [Estimates and cart totals](/estimates#relationship-to-tax-providers) for how tax fits into cart totals.

Configuration is stored in the secrets store as `taxes-avalara.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Enabling and disabling

The presence of `taxes-avalara.json` (with `enabled` not set to `false`) activates Avalara. To turn it off without deleting the file, set `enabled` to `false`.

## Writing the configuration

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/taxes-avalara.json" \
  -H "Authorization: Bearer {your-admin-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "accountNumber": "{avalara-account-number}",
    "licenseKey": "{avalara-license-key}",
    "serviceUrl": "https://rest.avatax.com/api/v2/transactions/createoradjust",
    "companyCode": "EXAMPLE_US",
    "originAddress": {
      "line1": "123 Warehouse Way",
      "city": "Portland",
      "region": "OR",
      "postalCode": "97201",
      "country": "US"
    }
  }'
```

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `accountNumber` | string | Avalara account number |
| `licenseKey` | string | Avalara license key. Treat as a secret |
| `serviceUrl` | string (HTTPS) | Full Avalara API endpoint URL (sandbox or production) |
| `companyCode` | string | Avalara company code for this site or country (e.g. `EXAMPLE_US`, `EXAMPLE_CAN`) |
| `originAddress` | object | Ship-from address used to determine tax jurisdiction |

The `originAddress` object requires `line1`, `city`, `region`, `postalCode`, and `country` (ISO 3166-1 alpha-2).

### Optional fields

| Field | Type | Description |
|-------|------|-------------|
| `enabled` | boolean | Whether Avalara is active. Defaults to `true` when the file exists |
| `currencyCode` | string | ISO 4217 currency code. Defaults to `USD` |
| `transactionType` | string | Avalara transaction type. Defaults to `SalesOrder` |
| `commit` | boolean | Whether to finalize the transaction in Avalara. Defaults to `false` (recorded but not committed) |
| `shippingCode` | string | Item code used for the shipping line. Defaults to `Freight` |
| `adjustmentReason` | string | Reason code for adjustment calls. Defaults to `Other` |
| `adjustmentDescription` | string | Optional description for adjustment calls |
| `timeoutMs` | number | Request timeout in milliseconds. Defaults to `5000` |
| `paymentMethodFees` | object | Per-payment-method tax adjustment multipliers applied to calculated tax, including configured fallback tax, keyed by payment method (e.g. `{ "chase": 0.02 }`) |
| `taxRules` | array | Conditional rules that select provider-backed or fallback tax and can adjust provider results |

A matching `paymentMethodFees` entry applies its multiplier to either the Avalara result or the configured rate-based fallback result. The adjustment updates the returned tax rate and total. When line-tax amounts are available or generated, they are adjusted as well and rounded so their sum matches the adjusted total.

## Conditional tax rules

Use `taxRules` when tax behavior depends on the payment method, checkout flow, or checkout entry point. Each rule requires a `name` and a `taxSource` of `provider` or `fallback`.

```json
{
  "taxRules": [
    {
      "name": "express-cart-adjustment",
      "match": {
        "paymentMethod": "apple-pay",
        "checkoutFlow": "express",
        "entryPoint": "cart"
      },
      "taxSource": "provider",
      "adjustments": {
        "taxAdjustmentRate": 0.1
      }
    },
    {
      "name": "default-provider",
      "taxSource": "provider"
    }
  ]
}
```

The optional `match` object supports these fields:

| Field | Values |
|-------|--------|
| `paymentMethod` | A non-empty payment method identifier |
| `checkoutFlow` | `standard` or `express` |
| `entryPoint` | `cart`, `checkout`, or `pdp` |

Omitted match fields act as wildcards. A rule without `match` is a default candidate. When multiple rules match, the rule with the most configured match fields wins; configuration order breaks ties.

A `provider` rule uses Avalara. Its optional `adjustments.taxAdjustmentRate` must be between `0` and `1`; `0.1` adds 10% to the calculated tax total and line-level tax values. A matched rule adjustment takes precedence over `paymentMethodFees`. A `fallback` rule skips Avalara and uses the configured rate-based tax table. Fallback rules cannot include `adjustments`.

Storefronts must send the matching `paymentMethod`, `checkoutFlow`, and `entryPoint` values in order estimates and order previews. See [Estimates and cart totals](/estimates#common-request-fields).

## Tax calculation flow

| Diagram |
| --- |
| ![Order estimation for a requested shipping method. Storefront posts an order estimate with items, a partial shipping address, the selected shipping method ID and the applicable payment method, checkout flow and entry point. The API calculates discounts and effective shipping cost, resolves tax configuration, and selects the most specific matching conditional tax rule, breaking ties by configuration order. If Avalara is enabled and the selected rule does not request fallback, the API posts to the configured Avalara service URL with discounted item lines, shipping, destination and configured origin address. The default transaction type is SalesOrder and commit defaults to false. The API validates the response and uses its line taxes and total tax. Request errors, timeout, unsuccessful HTTP responses, or invalid response data cause table-based fallback when available. If configuration is absent or disabled, or a matching fallback rule is selected, the API skips Avalara and uses the table-based fallback when available. With active configuration, an applicable rule tax adjustment takes precedence over the payment method fee and applies to provider tax or available fallback tax. With no enabled configuration, no provider-configured adjustment applies. The API returns HTTP 200 with shipping methods and their tax amounts and totals. This endpoint does not create an order or issue an estimate token. The partial-address estimate does not forward a street address or product-specific tax codes. Order preview is not drawn.](/docs/diagrams/avalara-tax-during-order-estimation-light-5607ac00554003ac46935463e36045de5b34c9a78a767b2daa84b2cefab0204b.jpg) |
| ![Order estimation for a requested shipping method. Storefront posts an order estimate with items, a partial shipping address, the selected shipping method ID and the applicable payment method, checkout flow and entry point. The API calculates discounts and effective shipping cost, resolves tax configuration, and selects the most specific matching conditional tax rule, breaking ties by configuration order. If Avalara is enabled and the selected rule does not request fallback, the API posts to the configured Avalara service URL with discounted item lines, shipping, destination and configured origin address. The default transaction type is SalesOrder and commit defaults to false. The API validates the response and uses its line taxes and total tax. Request errors, timeout, unsuccessful HTTP responses, or invalid response data cause table-based fallback when available. If configuration is absent or disabled, or a matching fallback rule is selected, the API skips Avalara and uses the table-based fallback when available. With active configuration, an applicable rule tax adjustment takes precedence over the payment method fee and applies to provider tax or available fallback tax. With no enabled configuration, no provider-configured adjustment applies. The API returns HTTP 200 with shipping methods and their tax amounts and totals. This endpoint does not create an order or issue an estimate token. The partial-address estimate does not forward a street address or product-specific tax codes. Order preview is not drawn.](/docs/diagrams/avalara-tax-during-order-estimation-dark-a7866b6ebc171589cf1dd6ae7ee7bb9dbe57d6104e418a5c01b410cbb4cdeaeb.jpg) |

Order estimate for one requested shipping method. Avalara receives discounted merchandise and effective shipping costs; a partial-address estimate does not send a street address or product-specific tax codes. Provider failures use table-based fallback when available. This estimate creates no order and issues no estimate token; order preview is a separate step.

## Next steps

- [Checkout overview](/checkout/overview): How tax fits into the order flow
- [Estimates and cart totals](/estimates): How tax is calculated during cart estimates
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [API reference](/api-reference): Complete API endpoint reference
