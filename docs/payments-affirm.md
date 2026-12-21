---
editorial:
  audience: "Developers and site administrators enabling Affirm financing"
  type: "how-to"
  goal: "Write a complete Affirm configuration for each country, choose redirect or modal checkout, and confirm that payment initiation for a test order returns the next step"
  prerequisites: "An admin session that can write secrets for the org and site, Affirm public and private API keys with the API base and script URLs for each region and environment, and HTTPS success and cancel URLs"
  success: "The secrets write returns 204 for the global or country path and initiating an affirm payment for a pending test order within the order total limits returns the next-step action"
title: "Affirm payments"
description: "Configuration schema for the Affirm buy-now-pay-later provider."
tags: "checkout, redirects, ttl"
daPath: "/checkout/payments/affirm"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.4"
    lastReviewedCommit: "4ebe8e1"
    lastContentCommit: "4ebe8e1"
---

# Affirm payments

Affirm is a buy-now-pay-later provider. At checkout the customer is taken through Affirm's flow (either a full-page redirect or an in-page modal) to set up financing, then returned to the storefront. Affirm is region-specific: a US account and a Canadian account use different keys and endpoints, configured with separate secret files per country.

Configuration is stored in the secrets store as `payments-affirm.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Writing the configuration

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/payments-affirm.json" \
  -H "Authorization: Bearer {your-admin-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "publicApiKey": "{affirm-public-api-key}",
    "privateApiKey": "{affirm-private-api-key}",
    "apiBaseUrl": "https://api.affirm.com",
    "affirmJsUrl": "https://cdn1.affirm.com/js/v2/affirm.js",
    "countryCode": "USA",
    "paymentAction": "auth_capture",
    "successUrl": "https://www.example.com/checkout/confirmation",
    "cancelUrl": "https://www.example.com/checkout/payment-failed"
  }'
```

For Canadian operation, write a full Affirm-Canada configuration to a country-scoped path such as `/ca/payments-affirm.json` with `countryCode: "CAN"`. Because resolution does not merge tiers, the country file must be complete on its own.

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `publicApiKey` | string | Affirm public API key (region-specific). Passed to the Affirm client and used for server-to-server calls |
| `privateApiKey` | string | Affirm private API key (region-specific). Treat as a secret |
| `apiBaseUrl` | string (HTTPS) | Affirm API base URL, from the Affirm dashboard |
| `affirmJsUrl` | string (HTTPS) | URL of the Affirm client script for the target region and environment |
| `countryCode` | string | Region the account operates in: `USA` (United States, USD) or `CAN` (Canada, CAD) |
| `paymentAction` | string | When Affirm settles: `auth_capture` (authorize and capture during checkout) or `authorize` (authorize only, capture when goods ship) |
| `successUrl` | string (HTTPS) | Storefront URL to return to after a successful payment. The order ID is appended as a query parameter |
| `cancelUrl` | string (HTTPS) | Storefront URL to return to after a failed or cancelled payment. The order ID is appended; buyer cancellations may also include `reason=customer_cancelled` |

### Optional fields

| Field | Type | Description |
|-------|------|-------------|
| `minOrderTotal` | number | Minimum order total (in the order's currency) for Affirm to be offered. Initiation below this is rejected. Affirm enforces its own floor as well |
| `maxOrderTotal` | number | Maximum order total for Affirm to be offered. Initiation above this is rejected |
| `merchantName` | string | Merchant display name shown on the Affirm checkout page |
| `checkoutMode` | string | How the Affirm client presents checkout: `modal` (in-page overlay) or `redirect` (full-page redirect, default) |

> The `enabled` field is reserved for future use. Configuring it does not currently change provider behavior.

## Checkout flow

| Diagram |
| --- |
| ![Successful redirect-mode Affirm checkout for an existing pending order within configured total limits. Storefront client posts order payment initiation with provider affirm, paymentMethod bnpl and an idempotency key. Edge Commerce API builds the checkout object with server-computed amounts in integer cents, without calling Affirm at initiation. It returns HTTP 200 with requires action, SDK checkout action, checkout object and Affirm script URL; the order enters payment processing. Storefront loads the script, calls affirm.checkout with the returned object, then opens checkout. The shopper completes financing at Affirm. The browser follows the configured confirmation URL to the API return callback with session ID and checkout token. The API authorizes the transaction at Affirm and receives a transaction ID, authorized status and amount. It verifies the authorized amount against the expected total. When the payment action is auth capture, it also captures the transaction and requires a successful capture response. With authorize mode, that capture step is skipped. The API records payment completed in either mode and redirects the browser to the configured success URL with order ID. Payment completed does not mean funds have been captured in authorize mode. Modal callbacks, cancellation and failure paths are not shown.](/docs/diagrams/affirm-checkout-sequence-light-a76aa5b9e0b5a9ffcc2a6191406632a1c18c70e4661844e4f98cacc6944d0061.jpg) |
| ![Successful redirect-mode Affirm checkout for an existing pending order within configured total limits. Storefront client posts order payment initiation with provider affirm, paymentMethod bnpl and an idempotency key. Edge Commerce API builds the checkout object with server-computed amounts in integer cents, without calling Affirm at initiation. It returns HTTP 200 with requires action, SDK checkout action, checkout object and Affirm script URL; the order enters payment processing. Storefront loads the script, calls affirm.checkout with the returned object, then opens checkout. The shopper completes financing at Affirm. The browser follows the configured confirmation URL to the API return callback with session ID and checkout token. The API authorizes the transaction at Affirm and receives a transaction ID, authorized status and amount. It verifies the authorized amount against the expected total. When the payment action is auth capture, it also captures the transaction and requires a successful capture response. With authorize mode, that capture step is skipped. The API records payment completed in either mode and redirects the browser to the configured success URL with order ID. Payment completed does not mean funds have been captured in authorize mode. Modal callbacks, cancellation and failure paths are not shown.](/docs/diagrams/affirm-checkout-sequence-dark-63242a367bba66e45b09075ecd3e146c67035a6b062d4e39efa4f5241b983eb5.jpg) |

Successful redirect-mode checkout. Initialization returns SDK checkout data, not a hosted-page redirect URL. The optional capture occurs only with the auth capture payment action; authorize mode also records payment completion but leaves the authorization uncaptured. Modal callbacks and failure paths are not shown.

## Next steps

- [Payments overview](/checkout/payments/overview): The payment flow
- [Order lifecycle](/orders/lifecycle): Order states and payment callbacks
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [API reference](/api-reference): Complete API endpoint reference
