---
title: "Chase Payment Reconciliation"
description: "Recover and reconcile stuck Chase hosted-payment-page orders through the administrative reconciliation API."
daPath: "/chase-payment-reconciliation"
tags: "superuser, hosted payment page, settlement, callbacks"
status: draft
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "unknown"
    lastReviewedCommit: "6eb5029"
    lastContentCommit: "6eb5029"
---

# Chase payment reconciliation

Use the Chase reconciliation endpoint to recover hosted-payment-page (HPP) orders that did not complete normally. Reconciliation checks the payment provider's result, applies the winning callback decision, and resumes settlement when an earlier attempt stopped partway through.

The endpoint is intended for administrative recovery. It requires an authenticated service request with superuser authorization.

## Endpoint

```http
POST /{org}/sites/{site}/payments/chase/reconcile
```

Example:

```bash
curl -X POST \
  -H "Authorization: Bearer {your-service-token}" \
  -H "Content-Type: application/json" \
  "https://api.adobecommerce.live/{org}/sites/{site}/payments/chase/reconcile"
```

The request must identify the HPP order to reconcile. Use the order identifier expected by your administrative integration in the request body:

```json
{
  "orderId": "{order-id}"
}
```

The reconciliation operation is safe to retry for the same order. If a previous attempt already completed a settlement step, a subsequent attempt resumes from the remaining work instead of creating a duplicate settlement.

## Authentication and authorization

Provide a service token in the `Authorization` header:

```http
Authorization: Bearer {your-service-token}
```

The token must have superuser authorization for the requested organization and site. Regular customer tokens and service tokens without superuser privileges cannot use this administrative operation.

Do not expose service tokens in browser code or customer-facing requests. Invoke reconciliation from a protected administrative service or operational tool.

## When to reconcile an order

Use reconciliation when a Chase HPP order remains stuck after the customer returns from the payment page or when the payment provider reports a result that the commerce order does not reflect.

Typical cases include:

- The customer completed payment, but the callback was interrupted.
- Multiple callbacks arrived and the order needs a single authoritative decision.
- Settlement stopped after completing only part of the required work.
- A callback was delayed or redirected before the order reached a final state.
- Operational recovery is required for an order that remains in a payment-processing state.

Reconciliation does not approve a payment that Chase has rejected. It brings the order into line with the provider result and the winning callback decision.

## How reconciliation handles callbacks

Chase callbacks are resolved through a claim decision so that concurrent callbacks cannot independently finalize the same order.

When callbacks compete for the same order:

1. A callback attempts to claim the order's payment decision.
2. The callback that wins the claim continues processing.
3. A callback that loses the claim follows the decision already recorded for the order.
4. The losing callback is redirected according to that decision instead of applying a conflicting result.

The reconciliation endpoint uses the same decision handling. It does not overwrite an established winning decision with a later callback or recovery request.

This prevents duplicate or contradictory payment outcomes when a customer refreshes the HPP return page, Chase retries a callback, or an administrative user starts reconciliation while a callback is still being processed.

## Settlement serialization and resumption

Settlement for a Chase order is serialized. Only one settlement operation can make progress for the order at a time.

If a settlement attempt is interrupted after completing some steps, a later reconciliation request resumes the incomplete work. It does not restart completed steps or create a second settlement for the same payment.

This behavior supports recovery from:

- Request timeouts
- Worker interruptions
- Callback retries
- Temporary provider or network failures
- Partial settlement completion

Run reconciliation again if the order remains unresolved after a transient failure. Repeated requests use the order's recorded claim and settlement state to avoid duplicate processing.

## Reconciliation outcomes

A successful response indicates that the reconciliation request was accepted and the order was processed according to its recorded Chase decision. The resulting order state depends on the provider outcome and the work that remained when reconciliation started.

| Outcome | Behavior |
| --- | --- |
| Payment accepted | The order proceeds through settlement or resumes incomplete settlement work. |
| Payment declined or failed | The order follows the failed-payment path and is not settled as a successful payment. |
| Callback decision already recorded | Reconciliation honors the existing winning decision. |
| Settlement already complete | No duplicate settlement work is performed. |
| Settlement incomplete | Reconciliation resumes the remaining settlement work. |
| Order or provider result cannot be reconciled | The request returns an error; investigate the order and provider details before retrying. |

A successful HTTP response does not mean that every order is a successful payment. Check the returned order or payment status to distinguish an accepted payment from a declined, failed, or otherwise unresolved result.

## Operational guidance

Before starting reconciliation:

1. Confirm the organization and site in the request URL.
2. Confirm that the order is a Chase HPP order.
3. Use a service token with superuser authorization.
4. Check whether another reconciliation or callback is currently processing the order.
5. Record the request and response for operational auditing.

After reconciliation:

1. Verify the order's payment and settlement status.
2. Confirm that the customer-facing order state matches the provider decision.
3. Retry only when the order remains incomplete and the error is recoverable.
4. Escalate unresolved provider or claim errors with the order identifier and reconciliation response.

The reconciliation endpoint is an administrative recovery mechanism. It does not change Chase payment decisions, bypass authentication, or allow a caller to force an order into a paid state.