---
editorial:
  audience: "Developers and site administrators enabling Forter fraud screening"
  type: "how-to"
  goal: "Write the Forter configuration to the secrets store, choose the fallback decision, and confirm that fraud evaluation runs for a test payment"
  prerequisites: "An admin session that can write secrets for the org and site, the Forter site ID and secret key from onboarding, the Forter orders API URL, and the payment providers in use for gateway metadata"
  success: "The secrets write returns 204 and, after a test payment attempt, the order journal for that order contains a fraud_evaluated entry"
title: "Forter fraud detection"
description: "Configuration schema for the Forter fraud detection provider."
tags: "risk scoring, checkout, secrets"
daPath: "/checkout/fraud/forter"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.4"
    lastReviewedCommit: "4ebe8e1"
    lastContentCommit: "4ebe8e1"
---

# Forter fraud detection

Forter is a real-time fraud detection service. When configured, the Edge Commerce API submits each transaction to Forter during the payment flow, and Forter returns an approve or decline decision before the payment is finalized. Fraud screening is optional: it is enabled simply by storing a Forter configuration. See [Order lifecycle](/orders/lifecycle) for payment state transitions and [Order journal](/orders/journal) for fraud outcome events.

Configuration is stored in the secrets store as `fraud-forter.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Enabling and disabling

The presence of `fraud-forter.json` enables fraud evaluation. To turn it off without deleting the file, set `enabled` to `false`.

## Writing the configuration

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/fraud-forter.json" \
  -H "Authorization: Bearer {your-admin-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "siteId": "{forter-site-id}",
    "secretKey": "{forter-secret-key}",
    "apiUrl": "https://api.forter-secure.com/v2/orders/",
    "onNotReviewed": "approve",
    "providers": {
      "chase": { "gatewayName": "chase", "gatewayMerchantId": "{merchant-id}" }
    }
  }'
```

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `siteId` | string | Forter site ID, provided at onboarding. Used in authentication and request headers |
| `secretKey` | string | Forter secret key, provided at onboarding. Treat as a secret |
| `apiUrl` | string (HTTPS) | Forter orders API base URL. Must include a trailing slash |

### Optional fields

| Field | Type | Description |
|-------|------|-------------|
| `enabled` | boolean | Whether fraud evaluation is active. Defaults to `true` when the file exists |
| `onNotReviewed` | string | What to do when Forter cannot make a decision: `approve` (proceed, default) or `decline` (cancel the order) |
| `providers` | object | Per-payment-provider metadata Forter needs for risk scoring, keyed by provider name |

### Provider metadata

The `providers` object carries gateway details for each payment provider you use. Known providers (`chase`, `chase-wallet`, `paypal`) accept these fields:

| Field | Type | Description |
|-------|------|-------------|
| `gatewayName` | string | Gateway name reported to Forter |
| `gatewayMerchantId` | string | Gateway-level merchant identifier used for risk scoring |

Providers not listed above are accepted as free-form string maps, so a new payment provider can be added without a schema change.

## Fraud evaluation flow

| Diagram |
| --- |
| ![Forter decision phase for Chase and PayPal payment integrations with an enabled Forter configuration. An existing pending order is used. The storefront initiates payment and includes the Forter session token as fraudToken when available. The API retains the token with the payment attempt. The provider-specific checkout flow and gateway verification occur before fraud evaluation; gateway capture timing differs by provider. The API sends order details, payment signals and the available fraud token to Forter. Forter returns an action. An approve action proceeds; a decline action cancels. A not reviewed action uses onNotReviewed, defaulting to approve. A pending action proceeds without waiting. Request errors, unsuccessful HTTP responses and invalid JSON are treated as provider unavailability and fail open, independently of onNotReviewed. The API records a fraud evaluated journal event, with not reviewed and provider unavailable for unavailability. If the mapped action is decline, the order is cancelled; reversal behavior is payment-provider-specific. Otherwise payment completion continues, subject to other provider checks and payment settlement status. The storefront receives its payment-provider-specific redirect or JSON result. It must read the stored payment outcome, rather than infer success from the Forter response alone. Gateway interactions, reversals, and settlement are not drawn.](/docs/diagrams/forter-evaluation-during-payment-light-1b055740455f8f9ea554af121c5997f15cf22c694d92482789fb07ab046e19fe.jpg) |
| ![Forter decision phase for Chase and PayPal payment integrations with an enabled Forter configuration. An existing pending order is used. The storefront initiates payment and includes the Forter session token as fraudToken when available. The API retains the token with the payment attempt. The provider-specific checkout flow and gateway verification occur before fraud evaluation; gateway capture timing differs by provider. The API sends order details, payment signals and the available fraud token to Forter. Forter returns an action. An approve action proceeds; a decline action cancels. A not reviewed action uses onNotReviewed, defaulting to approve. A pending action proceeds without waiting. Request errors, unsuccessful HTTP responses and invalid JSON are treated as provider unavailability and fail open, independently of onNotReviewed. The API records a fraud evaluated journal event, with not reviewed and provider unavailable for unavailability. If the mapped action is decline, the order is cancelled; reversal behavior is payment-provider-specific. Otherwise payment completion continues, subject to other provider checks and payment settlement status. The storefront receives its payment-provider-specific redirect or JSON result. It must read the stored payment outcome, rather than infer success from the Forter response alone. Gateway interactions, reversals, and settlement are not drawn.](/docs/diagrams/forter-evaluation-during-payment-dark-57b9fe1a46c6efc2cf31960bb209de7da49a252b29715a7fad590cc734bd165f.jpg) |

Forter decision phase for Chase and PayPal integrations. Gateway verification comes first; capture timing and reversal behavior depend on the payment provider. A Forter pending decision proceeds without waiting. The configured not-reviewed fallback does not control outages, which fail open. Payment settlement can still remain pending after fraud evaluation.

## Next steps

- [Payments overview](/checkout/payments/overview): How fraud screening fits into the payment flow
- [Order journal](/orders/journal): Read fraud and payment outcome events
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [API reference](/api-reference): Complete API endpoint reference
