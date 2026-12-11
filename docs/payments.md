---
editorial:
  audience: "Storefront developers and solution architects implementing payment"
  type: "explanation"
  goal: "Explain how a payment is initiated, which next-step action the storefront receives, how credentials are shared across provider variants, and why initiation is safe for guests"
  success: "The reader can name the action a flow returns (redirect, review or complete), explain why the amount is computed on the server, and identify which secret file each flow uses"
title: "Payments overview"
description: "The payment flow, supported providers, and how payment initiation works."
tags: "idempotency, webhooks, shared credentials, payment initiation safety, order review, callback URLs, cache control"
daPath: "/checkout/payments/overview"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "f8030ce"
---

# Payments overview

The Edge Commerce API collects payment for an order through a payment provider. Each provider is integrated behind a common model, so the storefront initiates payment the same way regardless of which provider handles it. The provider's credentials come from the [secrets store](/checkout/secrets), resolved by the order's country and locale. See [Order lifecycle](/orders/lifecycle) for how payment initiation changes order state.

## Supported providers

| Provider | Method | Flow | Configuration |
|----------|--------|------|---------------|
| Chase Payment Solutions | Card | Redirect to a hosted payment page | [Chase](/checkout/payments/chase) |
| PayPal | PayPal / card | Redirect to PayPal checkout | [PayPal](/checkout/payments/paypal) |
| Affirm | Buy-now-pay-later | Redirect or in-page modal | [Affirm](/checkout/payments/affirm) |
| Apple Pay | Wallet | In-sheet, processed through a payment processor | [Apple Pay](/checkout/payments/apple-pay) |

## The payment flow

Payment builds on the order estimate flow:

1. **Estimate and preview**: the storefront previews the cart to lock in shipping, tax, and discounts. The result is stored on the order when it is created.
2. **Order creation**: the order is created with its locked-in estimates. The customer agrees to pay.
3. **Payment initiation**: the storefront initiates payment for the order, naming the provider. The API loads the provider's credentials from the secrets store, computes the amount from the stored order (never from client input), and returns the next step for the customer.
4. **Customer completes payment**: for redirect-based providers, the customer is sent to the provider's hosted page to enter payment details. Card data never passes through the storefront or the API.
5. **Verification and confirmation**: the provider returns the result, and the API verifies it directly with the provider. For Chase, the provider can return the customer through a configured callback URL before the API processes the result. For standard flows, payment is captured and the order state is updated before the customer is redirected to the configured success or cancel URL. For PayPal order-review flows, capture is deferred until the customer explicitly confirms the order on the storefront review page.

Payment callback route responses, including errors, include `Cache-Control: no-store`. If a storefront or CDN proxy handles these routes, it must preserve this behavior. Caching a redirect or error can break the payment-session return for that customer.

### Next-step actions

When payment is initiated, the API returns an action that tells the storefront what to do next. The action depends on the provider and method:

| Action | Meaning |
|--------|---------|
| `redirect` | Send the customer to the provider's hosted page (Chase card, PayPal, Affirm) |
| `review` | Route the customer to the storefront order-review page after PayPal approval. Payment capture is deferred until the customer confirms the order. |
| `complete` | Payment completed without a redirect; no further customer action (wallet flows) |

### PayPal order review

PayPal can require an order-review step independently for the standard checkout and Express flows. Configure `orderReview.checkout` for the redirect checkout flow or `orderReview.express` for inline Express buttons.

When enabled for a flow:

1. The customer approves the payment in PayPal.
2. The API returns the customer to the configured `reviewUrl`, appending the order ID as a query parameter.
3. The order enters the `payment_requires_confirmation` state and the API returns the `review` action.
4. The storefront displays the order review and calls the payment confirmation endpoint only after the customer selects **Complete order**.
5. The API captures the approved PayPal payment and completes the order payment.

Set `reviewUrl` when either order-review option is enabled. When order review is not enabled, PayPal captures payment immediately after approval and sends the customer to `successUrl`.

For order-review payments, the storefront can complete or abandon the review:

- `POST /{org}/sites/{site}/orders/{orderId}/payments/confirm` captures the approved PayPal payment. Send a JSON body with a required `idempotencyKey`. Concurrent confirmation requests are serialized so only one capture is sent. The response reports `completed`, `pending`, or `failed`. A retryable `503` means the capture is in progress or encountered a transient error; retry with the same idempotency key.
- `POST /{org}/sites/{site}/orders/{orderId}/payments/cancel` abandons the review without calling PayPal. It transitions an order in `payment_requires_confirmation` to `payment_cancelled`, supports unauthenticated guest checkout, and is idempotent when called again for an already-cancelled order.

A PayPal capture can be accepted while its funds remain unsettled, such as for an eCheck or bank-funded payment. In that case, the order moves to `payment_pending` rather than `payment_completed`. The storefront can show the payment as pending, and settlement processing updates the order when the payment provider's settlement webhook is received.

## Shared credentials across provider variants

Some providers expose more than one flow that share the same merchant account. These variants reuse a single secret file rather than requiring a duplicate:

- The **Chase wallet** flow (Apple Pay or Google Pay processed through Chase) uses the [`payments-chase`](/checkout/payments/chase) credentials.
- The **PayPal Express** flow uses the [`payments-paypal`](/checkout/payments/paypal) credentials.

You do not create separate secret files for these variants.

## How initiation stays safe

Payment initiation does not require customer authentication, so guests can check out. It is protected by several layered controls instead:

- **Server-computed amount**: the charge is derived from the stored order and its locked-in estimates, never from the request body, so the total cannot be manipulated.
- **Payable orders only**: only an order that has not already been paid, cancelled, or moved past the payable state accepts a payment initiation.
- **Single active initiation**: once an order enters payment processing it does not accept further initiations; once it is paid or cancelled it is terminal.
- **Per-order attempt limit**: the number of payment attempts for a single order is capped to deter card-testing abuse.
- **Idempotency key**: every initiation includes a client-generated key, so a retried request returns the original result instead of starting a second payment.

## Next steps

- [Order lifecycle](/orders/lifecycle): Understand payment state transitions
- [Chase](/checkout/payments/chase) · [PayPal](/checkout/payments/paypal) · [Affirm](/checkout/payments/affirm) · [Apple Pay](/checkout/payments/apple-pay): Provider configuration
- [Secrets store](/checkout/secrets): How payment credentials are stored and resolved
- [API reference](/api-reference): Complete API endpoint reference