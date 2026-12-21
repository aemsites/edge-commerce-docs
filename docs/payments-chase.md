---
editorial:
  audience: "Developers and site administrators enabling Chase card payments"
  type: "how-to"
  goal: "Write the Chase Hosted Pay Page configuration to the secrets store and confirm that payment initiation for a test order returns a redirect to the hosted page"
  prerequisites: "An admin session that can write secrets for the org and site, the Hosted Pay Page identifier, API token and endpoint URLs from Chase, and HTTPS success and cancel URLs on the storefront"
  success: "The secrets write returns 204 and initiating a chase payment for a pending test order returns a redirect action to the hosted page"
title: "Chase payments"
description: "Configuration schema for the Chase Payment Solutions provider."
tags: "google pay, apple pay, installments, avs checks, checkout, callback URLs"
daPath: "/checkout/payments/chase"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "f8030ce"
---

# Chase payments

Chase Payment Solutions is integrated through the Orbital Hosted Pay Page (HPP): the customer is redirected to a Chase-hosted page to enter their card details, so card data never touches the storefront or the API. After payment, Chase returns the customer to the API, which verifies the transaction directly with Chase before confirming the order.

Configuration is stored in the secrets store as `payments-chase.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Writing the configuration

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/payments-chase.json" \
  -H "Authorization: Bearer {your-admin-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "hostedSecureId": "{hosted-secure-id}",
    "hostedSecureApiToken": "{hosted-secure-api-token}",
    "initUrl": "https://{merchant}.chasepaymentechhostedpay-var.com/direct/services/request/init",
    "redirectUrl": "https://{merchant}.chasepaymentechhostedpay-var.com/securepayments/a1/cc_collection.php",
    "serviceUrl": "https://{merchant}.chasepaymentechhostedpay-var.com/direct/services/request/query",
    "successUrl": "https://www.example.com/checkout/confirmation",
    "cancelUrl": "https://www.example.com/checkout/payment-failed",
    "creditCardTypes": ["Visa", "MasterCard", "American Express", "Discover"],
    "transType": "auth_capture"
  }'
```

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `hostedSecureId` | string | Merchant Hosted Pay Page identifier. Sent on every call to Chase |
| `hostedSecureApiToken` | string | API token that authenticates calls to Chase. Treat as a secret |
| `initUrl` | string (HTTPS) | Hosted Pay Page Init URL that creates a payment session |
| `redirectUrl` | string (HTTPS) | Hosted Pay Page the customer is redirected to for card entry |
| `serviceUrl` | string (HTTPS) | Hosted Pay Page Service URL that queries and verifies a completed transaction |
| `successUrl` | string (HTTPS) | Storefront URL to return to after a successful payment. The order ID is appended as a query parameter |
| `cancelUrl` | string (HTTPS) | Storefront URL to return to after a failed or cancelled payment. The order ID is appended as a query parameter; buyer cancellations may also include `reason=customer_cancelled` |

### Optional fields

| Field | Type | Description |
|-------|------|-------------|
| `creditCardTypes` | string[] | Card brands accepted on the hosted page. One or more of `Visa`, `MasterCard`, `American Express`, `Discover`, `JCB`, `Diners Club` |
| `transType` | string | When funds are captured: `auth_capture` (authorize and capture immediately, default), `auth_only` (authorize only, capture later), or `store_authorize` (authorize and store credentials for installments) |
| `maxUserRetries` | number | How many times the customer can retry card entry on the hosted page (0–10) before Chase redirects to the cancel URL |
| `templateUrl` | string (HTTPS) | URL of a merchant-hosted template used to brand the Chase hosted page |
| `safetechMerchantId` | string | Enables Chase SafeTech fraud screening. When set, Chase runs fraud rules and can decline a transaction before approval. Omit to disable |
| `callbackReturnUrl` | string (HTTPS) | Overrides the default API callback URL for successful payment returns. Must be a valid HTTPS URL. The signed `sessionId` is added as a query parameter. Set this to a storefront URL that proxies the API's Chase return route when the browser should remain on the storefront origin |
| `callbackCancelUrl` | string (HTTPS) | Overrides the default API callback URL for cancelled or failed payment returns. Must be a valid HTTPS URL. The signed `sessionId` is added as a query parameter. Set this to a storefront URL that proxies the API's Chase cancel route when the browser should remain on the storefront origin |

> The schema also defines several fields reserved for future capabilities (Orbital Gateway credentials such as `username`, `password`, `merchantId`, `terminalId`, `bin`, `avsUrl`, and `orbitalEndpoint`, plus `enabled`, `title`, and `language`). Configure them only when your implementation requires the corresponding wallet or Orbital feature.

## Apple Pay and Google Pay through Chase

Apple Pay and Google Pay can be processed through the same Chase account using the wallet flow. That flow reuses this `payments-chase.json` configuration; you do not create a separate secret file for it. See [Apple Pay](/checkout/payments/apple-pay) for the Apple-side identity configuration that accompanies it.

## Next steps

- [Payments overview](/checkout/payments/overview): The payment flow
- [Order lifecycle](/orders/lifecycle): Order states and payment callbacks
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [Apple Pay](/checkout/payments/apple-pay): Apple Pay merchant identity

| Diagram |
| --- |
| ![Successful Chase Hosted Pay Page sequence. The storefront posts payment initiation for a pending order using provider chase, paymentMethod card, and an idempotencyKey. The API initializes a session with Chase, which returns a session identifier called uID. The API returns requires_action with redirectUrl and records payment_processing. The browser opens that URL and the shopper enters card details at Chase. The browser returns from Chase to the API callback. The API queries Chase's serviceUrl for the transaction result, checks approval and configured fraud evaluation, and completes the order in payment_completed state. It redirects the browser to successUrl with orderId. This diagram shows normal successful completion only. The storefront must verify stored order state rather than treating a redirect alone as proof of completion. Failure and cancellation paths are covered in the accompanying test instructions.](/docs/diagrams/chase-hosted-payment-flow-light-f762511d095b9dc8270a565bff4d965cb9fea6819fda947ea9a208fb20ac22ea.jpg) |
| ![Successful Chase Hosted Pay Page sequence. The storefront posts payment initiation for a pending order using provider chase, paymentMethod card, and an idempotencyKey. The API initializes a session with Chase, which returns a session identifier called uID. The API returns requires_action with redirectUrl and records payment_processing. The browser opens that URL and the shopper enters card details at Chase. The browser returns from Chase to the API callback. The API queries Chase's serviceUrl for the transaction result, checks approval and configured fraud evaluation, and completes the order in payment_completed state. It redirects the browser to successUrl with orderId. This diagram shows normal successful completion only. The storefront must verify stored order state rather than treating a redirect alone as proof of completion. Failure and cancellation paths are covered in the accompanying test instructions.](/docs/diagrams/chase-hosted-payment-flow-dark-a4e2a9719ee54e467f38abf50271d941888f5774c594bb92de60d071a7872249.jpg) |

Normal successful card checkout using the Chase Hosted Pay Page. The API queries Chase directly before completing the order; the browser return alone does not confirm payment. Failure, cancellation, and recovery paths are not shown.
