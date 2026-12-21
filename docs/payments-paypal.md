---
editorial:
  audience: "Developers and site administrators enabling PayPal payments"
  type: "how-to"
  goal: "Write the PayPal configuration for sandbox or production, decide whether to enable order review, and confirm that payment initiation for a test order returns a redirect to PayPal"
  prerequisites: "An admin session that can write secrets for the org and site, a PayPal REST client ID and secret for the target environment, and HTTPS success and cancel URLs, plus a review URL when order review is enabled"
  success: "The secrets write returns 204 and initiating a paypal payment for a pending test order returns a redirect action to PayPal, and with order review enabled approval returns the buyer to the review URL with the order in payment_requires_confirmation"
title: "PayPal payments"
description: "Configuration schema for the PayPal Orders v2 provider."
tags: "checkout, redirects, sandbox mode, order review"
daPath: "/checkout/payments/paypal"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "c564649"
---

# PayPal payments

PayPal is integrated through the Orders v2 REST API. The customer is redirected to PayPal's checkout to approve the payment, then returned to the storefront. When order review is enabled, payment capture is deferred until the customer explicitly confirms the order on the storefront. The PayPal Express variant uses the same configuration.

Configuration is stored in the secrets store as `payments-paypal.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Writing the configuration

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/payments-paypal.json" \
  -H "Authorization: Bearer {your-admin-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "clientId": "{paypal-client-id}",
    "clientSecret": "{paypal-client-secret}",
    "apiBaseUrl": "https://api-m.paypal.com",
    "successUrl": "https://www.example.com/checkout/confirmation",
    "cancelUrl": "https://www.example.com/checkout/payment-failed",
    "brandName": "Example Store",
    "shippingPreference": "set_provided_address"
  }'
```

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `clientId` | string | PayPal REST API client ID, from the PayPal Developer Dashboard |
| `clientSecret` | string | PayPal REST API client secret. Treat as a secret |
| `apiBaseUrl` | string | PayPal API environment. Must be one of `https://api-m.paypal.com` (production) or `https://api-m.sandbox.paypal.com` (sandbox) |
| `successUrl` | string (HTTPS) | Storefront URL to return to after a successful payment. The order ID is appended as a query parameter |
| `cancelUrl` | string (HTTPS) | Storefront URL to return to after a failed or cancelled payment. The order ID and a reason are appended |

The `apiBaseUrl` is restricted to PayPal's two known hostnames so a misconfiguration cannot redirect payment traffic elsewhere.

### Optional fields

| Field | Type | Description |
|-------|------|-------------|
| `merchantId` | string | PayPal merchant account ID. Used for fraud evaluation as the gateway merchant ID |
| `paymentAction` | string | When funds are collected: `capture` (authorize and capture immediately, default) or `authorize` (hold, capture later) |
| `allowedCountries` | string[] | ISO 3166-1 alpha-2 codes restricting where PayPal is offered. Empty means all countries |
| `brandName` | string | Merchant name shown on PayPal's checkout page |
| `landingPage` | string | Which page PayPal shows first: `login`, `guest_checkout`, or `no_preference` (default) |
| `shippingPreference` | string | Which shipping address PayPal uses: `set_provided_address` (use the order's address), `get_from_file` (use the buyer's PayPal address), or `no_shipping` |
| `orderReview` | object | Controls whether payment capture waits for storefront order confirmation. Set `checkout` to `true` for the standard redirected checkout flow, `express` to `true` for PayPal Express, or both. Each flow defaults to `false` when omitted. |
| `orderReview.checkout` | boolean | Enables order review for the standard redirected checkout flow |
| `orderReview.express` | boolean | Enables order review for the PayPal Express flow |
| `reviewUrl` | string (HTTPS) | Storefront URL to return to after PayPal approval when order review is enabled. The order ID is appended as a query parameter. Required when `orderReview.checkout` or `orderReview.express` is `true`; ignored otherwise. |
| `locale` | string | PayPal checkout page locale (e.g. `en-US`). When empty, PayPal auto-detects from the browser |

When order review is enabled for either flow, `reviewUrl` must be a valid HTTPS URL with a hostname. PayPal uses `CONTINUE` checkout behavior for that flow; when review is disabled, it uses `PAY_NOW`. The checkout behavior is derived from the applicable `orderReview` flag. The standalone `userAction` setting is no longer supported and should be removed from existing configurations.

When order review is enabled for a flow, PayPal approval returns the customer to `reviewUrl` and leaves the order in `payment_requires_confirmation`. No funds are captured at approval. Your storefront must display an order-review step and explicitly confirm the order to capture payment. Without order review, payment is processed after approval and the customer is sent to `successUrl`. If PayPal reports the payment as pending, the order enters `payment_pending` while settlement completes.

> The `enabled` field is reserved for future use. Configuring it does not currently change provider behavior.

## Next steps

- [Payments overview](/checkout/payments/overview): The payment flow
- [Order lifecycle](/orders/lifecycle): Order states and payment callbacks
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [API reference](/api-reference): Complete API endpoint reference

| Diagram |
| --- |
| ![A pending order already exists. The storefront initiates a standard PayPal payment with an idempotency key. Edge Commerce API creates a PayPal order, receives an approval URL, and returns a redirect result. The browser opens PayPal and the shopper approves, then the browser follows the return to the API callback. With order review disabled, the API captures the payment, checks the amount, currency and configured fraud checks, records completion and redirects to the success page. With order review enabled, the API records that confirmation is required without capture and redirects to the review page. After the shopper explicitly confirms, the storefront posts payment confirmation with an idempotency key. The API captures, checks the result, records completion and returns completed JSON. Only successful completed transactions using the default capture action are drawn. Pending transactions instead enter a pending payment state. A success-page redirect alone does not prove completion. PayPal Express, authorize mode and failure paths are not drawn.](/docs/diagrams/paypal-redirected-checkout-light-e83e0a07705cc25791db4a560d2cd2a749fff26f306d4393a7aca81de758b923.jpg) |
| ![A pending order already exists. The storefront initiates a standard PayPal payment with an idempotency key. Edge Commerce API creates a PayPal order, receives an approval URL, and returns a redirect result. The browser opens PayPal and the shopper approves, then the browser follows the return to the API callback. With order review disabled, the API captures the payment, checks the amount, currency and configured fraud checks, records completion and redirects to the success page. With order review enabled, the API records that confirmation is required without capture and redirects to the review page. After the shopper explicitly confirms, the storefront posts payment confirmation with an idempotency key. The API captures, checks the result, records completion and returns completed JSON. Only successful completed transactions using the default capture action are drawn. Pending transactions instead enter a pending payment state. A success-page redirect alone does not prove completion. PayPal Express, authorize mode and failure paths are not drawn.](/docs/diagrams/paypal-redirected-checkout-dark-633ca80fe8ad8f5c01010bcf9089bb305498ad4df2e143bc1a3f6226eee8ec60.jpg) |

Standard redirected checkout using the default capture action. The two branches show successful completed transactions. Pending payments remain pending; verify stored order state rather than treating a success-page redirect as proof of completion. PayPal Express, authorize mode and failure paths are not shown.
