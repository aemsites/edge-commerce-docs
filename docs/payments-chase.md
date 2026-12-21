---
editorial:
  audience: "Developers and site administrators enabling Chase card payments"
  type: "how-to"
  goal: "Write the Chase configuration, verify that Hosted Pay Page initiation returns a redirect, and test Apple Pay processing through Chase"
  prerequisites: "An admin session that can write secrets for the org and site, Chase merchant credentials and endpoint URLs, HTTPS storefront success and cancel URLs, and a pending test order with authorized order lookup; Apple Pay also needs configured merchant identity, a provisioned merchant certificate, and a storefront wallet integration"
  success: "The secrets write returns 204, HPP initiation returns a hosted-page redirect, and an approved Apple Pay test payment returns completed JSON without a redirect"
title: "Chase payments"
description: "Configure Chase Hosted Pay Page and Apple Pay processing, and test both checkout flows."
tags: "google pay, installments, avs checks, checkout, callback URLs, idempotency, order states"
daPath: "/checkout/payments/chase"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.4"
    lastReviewedCommit: "4ebe8e1"
    lastContentCommit: "4ebe8e1"
---

# Chase payments

Use Chase's hosted card-entry flow or process an Apple Pay wallet payment without a hosted-page redirect. The two flows share provider configuration but use different payment request fields and result handling.

Configuration is stored in the secrets store as `payments-chase.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Writing the configuration

You need an admin session scoped to this organization and site with `secrets:write`; service tokens cannot write secrets. Obtain the Hosted Pay Page identifier, API token, and endpoint URLs from Chase, and prepare HTTPS storefront success and cancel pages. For testing, use the test credentials, endpoints, and card details supplied for your Chase merchant setup, not real card details.

```bash
curl -i -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/payments-chase.json" \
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

A successful write returns `204 No Content`. If it fails, check the [secrets store response codes](/checkout/secrets#response-codes) before testing payment. Apple Pay additionally needs the [wallet credentials](#apple-pay-wallet-through-chase) below in this same secret.

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `hostedSecureId` | string | Merchant Hosted Pay Page identifier. Sent on HPP initialization and transaction-query calls |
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

Orbital credentials are used by the wallet flow and transaction reversals; they are not merely reserved fields. See the wallet configuration below. The `enabled`, `title`, and `language` fields remain reserved and are not used to select or enable these flows.

## Hosted Pay Page (HPP)

Chase Payment Solutions is integrated through the Orbital Hosted Pay Page (HPP): the customer is redirected to a Chase-hosted page to enter their card details, so card data never touches the storefront or the API. After payment, Chase returns the customer to the API, which verifies the transaction directly with Chase before confirming the order.

### Test the hosted payment flow

Start with a `pending` test order in the same organization and site. Follow [Create the order](/orders/lifecycle#create-the-order) for preview and creation, and [Initiate payment](/orders/lifecycle#initiate-payment) for the shared request rules. To verify the result, also prepare an account or integration authorized to [retrieve this order](/orders/lifecycle#retrieve-and-list-orders). Payment initiation supports guest checkout; it does not need the admin credentials used to write secrets.

| Diagram |
| --- |
| ![Successful Chase Hosted Pay Page sequence. The storefront posts payment initiation for a pending order using provider chase, paymentMethod card, and an idempotencyKey. The API initializes a session with Chase, which returns a session identifier called uID. The API returns requires_action with redirectUrl and records payment_processing. The browser opens that URL and the shopper enters card details at Chase. The browser returns from Chase to the API callback. The API queries Chase's serviceUrl for the transaction result, checks approval and configured fraud evaluation, and completes the order in payment_completed state. It redirects the browser to successUrl with orderId. This diagram shows normal successful completion only. The storefront must verify stored order state rather than treating a redirect alone as proof of completion. Failure and cancellation paths are covered in the accompanying test instructions.](/docs/diagrams/chase-hosted-payment-flow-light-f762511d095b9dc8270a565bff4d965cb9fea6819fda947ea9a208fb20ac22ea.jpg) |
| ![Successful Chase Hosted Pay Page sequence. The storefront posts payment initiation for a pending order using provider chase, paymentMethod card, and an idempotencyKey. The API initializes a session with Chase, which returns a session identifier called uID. The API returns requires_action with redirectUrl and records payment_processing. The browser opens that URL and the shopper enters card details at Chase. The browser returns from Chase to the API callback. The API queries Chase's serviceUrl for the transaction result, checks approval and configured fraud evaluation, and completes the order in payment_completed state. It redirects the browser to successUrl with orderId. This diagram shows normal successful completion only. The storefront must verify stored order state rather than treating a redirect alone as proof of completion. Failure and cancellation paths are covered in the accompanying test instructions.](/docs/diagrams/chase-hosted-payment-flow-dark-a4e2a9719ee54e467f38abf50271d941888f5774c594bb92de60d071a7872249.jpg) |

Normal successful card checkout using the Chase Hosted Pay Page. The API queries Chase directly before completing the order; the browser return alone does not confirm payment. Failure, cancellation, and recovery paths are not shown.

1. Generate an `idempotencyKey` for the attempt and initiate payment using the returned order ID. Keep the key if the request must be retried.

   ```bash
   curl -i -X POST "https://api.adobecommerce.live/{org}/sites/{site}/orders/{orderId}/payments" \
     -H "Content-Type: application/json" \
     -d '{
       "provider": "chase",
       "paymentMethod": "card",
       "idempotencyKey": "{payment-attempt-key}"
     }'
   ```

2. Verify HTTP `200`, `status: "requires_action"`, `action: "redirect"`, and a `redirectUrl`. The order enters `payment_processing`; initiation has not confirmed payment. This illustrative response uses the hosted-page URL from the configuration example, not an executed test result:

   ```json
   {
     "orderId": "{full-order-id}",
     "paymentAttemptId": "{payment-attempt-id}",
     "provider": "chase",
     "status": "requires_action",
     "action": "redirect",
     "redirectUrl": "https://{merchant}.chasepaymentechhostedpay-var.com/securepayments/a1/cc_collection.php?uID={payment-session-id}"
   }
   ```

3. Open the exact returned `redirectUrl` in the shopper's browser and complete the test transaction on Chase's hosted page. In the normal successful flow, the API queries Chase, checks approval and configured fraud evaluation, and completes the order before redirecting to `successUrl` with `orderId` appended. Retrieve the order using the authorized access prepared above and verify `state: "payment_completed"`. Do not infer completion from the browser redirect alone.

If the test fails:

- HTTP `400`: check the required request fields and that `paymentMethod` is `card`.
- HTTP `422`: inspect the error details for an order that is not `pending`, missing provider configuration, or an exceeded attempt limit. Check the order's [country or locale configuration](/checkout/secrets#country-and-locale-scoping). Changing the key does not make a non-pending order payable.
- HTTP `502` or retryable HTTP `503`: inspect the error and retry initiation with the same key rather than starting another attempt with a new key.
- Browser cancellation, a declined payment, or failed verification: inspect the saved order state and [payment result handling guidance](/orders/lifecycle#payment-result-handling). If the order is `payment_cancelled`, restart checkout instead of initiating another payment on that order.

## Apple Pay wallet through Chase

Apple Pay and Google Pay can be processed through the same Chase account using the wallet flow. That flow reuses this `payments-chase.json` configuration; you do not create a separate secret file for it. See [Apple Pay](/checkout/payments/apple-pay) for the Apple-side identity configuration that accompanies it.

The following procedure covers Apple Pay. It uses `provider: "chase-wallet"` and `paymentMethod: "apple-pay"`, not the HPP combination `chase` and `card`. The API processes the wallet transaction during initiation and returns JSON without a hosted-page redirect or a separate confirmation request.

### Prepare wallet configuration

You need the admin access described above to update secrets, a configured [Apple Pay merchant identity](/checkout/payments/apple-pay) with its merchant certificate provisioned for the site, and an existing storefront integration that completes Apple merchant validation and receives payment-authorization events. Use a supported Apple Pay test setup and a separate `pending` test order created through [Order lifecycle](/orders/lifecycle#create-the-order). Prepare authorized order lookup access as for the HPP test.

Add these fields to the complete `payments-chase.json` object and write the whole object again; writing a fragment does not merge it with the stored configuration. Obtain the values from Chase:

| Field | Type | Wallet use |
|-------|------|------------|
| `orbitalEndpoint` | string (HTTPS) | Chase Orbital JSON endpoint for wallet transactions |
| `username` | string | Orbital connection username |
| `password` | string | Orbital connection password; keep it secret |
| `merchantId` | string | Chase merchant account identifier, distinct from the Apple merchant ID |

The secret-write schema still requires all seven fields in [Required fields](#required-fields), even when you use the secret for wallet processing. Country and locale overrides must each be complete; they are not merged. For transaction reversals after a fraud decline, also configure Chase's `avsUrl`, `terminalId`, and `bin`, alongside the Orbital username, password, and merchant ID.

### Test the wallet payment

This example starts after merchant validation in your existing Apple Pay payment-authorization handler. It illustrates the Chase payment request, not a complete Apple Pay storefront implementation.

| Diagram |
| --- |
| ![Successful Apple Pay express checkout after merchant validation. Participants: storefront client, on-device Apple Pay sheet, Edge Commerce API, Chase Orbital. The client opens the sheet; the shopper selects an address there. Numbered handoffs: 1, sheet sends the address selection event to client; 2, client posts cart and address to /estimate/shipping; 3, API returns rates to client; 4, client updates sheet choices. Shopper selects a method. 5, sheet sends method event to client; 6, client posts selected checkout to /orders/preview; 7, API returns totals and estimateToken; 8, client updates sheet totals. The sheet never calls the API directly. Shopper authorizes the updated total on device; sheet returns an Apple Pay token to client, not a final Chase payment result. Client creates the reviewed order with estimateToken, receives a pending order ID, and posts order payments with chase-wallet, apple-pay, unchanged token, and idempotencyKey. API sets payment_processing, submits to Chase, receives approval, evaluates configured fraud checks, and sets payment_completed. API returns 200 JSON with status completed to client, without HPP redirect, return callback, or separate confirmation. Shipping estimates do not issue a token or create an order. Re-estimate and preview again if shipping changes before authorization. Guest preview and creation send X-Recaptcha-Token when required. Success only: HTTP 200 can also carry status failed. Reuse the initiation key on retries.](/docs/diagrams/apple-pay-through-chase-light-3ef18fd9587ae4f86c1a7d8b869e50927871a6af6f05e24a4c9ff22409eb6a62.jpg) |
| ![Successful Apple Pay express checkout after merchant validation. Participants: storefront client, on-device Apple Pay sheet, Edge Commerce API, Chase Orbital. The client opens the sheet; the shopper selects an address there. Numbered handoffs: 1, sheet sends the address selection event to client; 2, client posts cart and address to /estimate/shipping; 3, API returns rates to client; 4, client updates sheet choices. Shopper selects a method. 5, sheet sends method event to client; 6, client posts selected checkout to /orders/preview; 7, API returns totals and estimateToken; 8, client updates sheet totals. The sheet never calls the API directly. Shopper authorizes the updated total on device; sheet returns an Apple Pay token to client, not a final Chase payment result. Client creates the reviewed order with estimateToken, receives a pending order ID, and posts order payments with chase-wallet, apple-pay, unchanged token, and idempotencyKey. API sets payment_processing, submits to Chase, receives approval, evaluates configured fraud checks, and sets payment_completed. API returns 200 JSON with status completed to client, without HPP redirect, return callback, or separate confirmation. Shipping estimates do not issue a token or create an order. Re-estimate and preview again if shipping changes before authorization. Guest preview and creation send X-Recaptcha-Token when required. Success only: HTTP 200 can also carry status failed. Reuse the initiation key on retries.](/docs/diagrams/apple-pay-through-chase-dark-bb8fc62b372a0228ec45530260ec44577c758d64dd5375b2cebe6a6adeff09ed.jpg) |

Illustrative storefront orchestration for Apple Pay express checkout through Chase. The shopper selects the address and shipping method in the on-device sheet; the storefront client receives those events, calls the API, and updates the sheet's shipping choices and totals. Shipping estimates return rates, while selected-order preview supplies totals and the estimateToken used for creation. After authorization, the sheet returns the Apple Pay token, not the final payment result. Chase processing returns its result in initiation JSON, without an HPP redirect, provider return callback, or separate confirmation request. Merchant validation is already complete; failures are not shown.

1. When the shopper authorizes Apple Pay, forward the entire `event.payment.token` object unchanged. It must contain `paymentData` and a nonempty `transactionIdentifier`; do not substitute just `paymentData` or stringify it separately. Retain one idempotency key for this attempt and include the billing contact supplied by Apple Pay:

   ```javascript
   const response = await fetch(
     "https://api.adobecommerce.live/{org}/sites/{site}/orders/{orderId}/payments",
     {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({
         provider: "chase-wallet",
         paymentMethod: "apple-pay",
         idempotencyKey: "{payment-attempt-key}",
         token: event.payment.token,
         billingContact: event.payment.billingContact,
       }),
     },
   );
   const result = await response.json();
   ```

2. Check both the HTTP response and `result.status`. Normal successful processing returns HTTP `200` with `status: "completed"`; the order passes through `payment_processing` to `payment_completed`. An illustrative response excerpt is:

   ```json
   {
     "orderId": "{full-order-id}",
     "paymentAttemptId": "{payment-attempt-id}",
     "provider": "chase-wallet",
     "status": "completed",
     "transactionId": "{chase-transaction-id}"
   }
   ```

3. Handle the result in the storefront without looking for `redirectUrl`. Verify the saved order's `payment_completed` state through the authorized order lookup. These examples were checked against source, not executed against Chase.

HTTP `200` can also carry `status: "failed"` and `checkoutFailure`; it is not proof of success. For declines, provider errors, or fraud rejection, use the [payment result handling guidance](/orders/lifecycle#payment-result-handling). Retry the same attempt with the same key; if the order is `payment_cancelled`, restart checkout rather than sending a new key for that order. HTTP `400` can indicate a missing token, missing `paymentData` or `transactionIdentifier`, or a payment method other than `apple-pay`.

## Next steps

- [Payments overview](/checkout/payments/overview): The payment flow
- [Order lifecycle](/orders/lifecycle): Order states and payment callbacks
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [Apple Pay](/checkout/payments/apple-pay): Apple Pay merchant identity
