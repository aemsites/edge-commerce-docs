---
editorial:
  audience: "Developers and site administrators enabling ID.me group verification"
  type: "how-to"
  goal: "Write the ID.me OAuth configuration, register the exact redirect URI, and confirm that a verified customer receives the configured coupon"
  prerequisites: "An admin session that can write secrets for the org and site, the ID.me OAuth client ID and secret, the redirect URI registered with ID.me, and an existing coupon type and code for verified customers"
  success: "The secrets write returns 204 and, in the sandbox, a verification returns the customer to the callback and the configured coupon applies in estimates"
title: "ID.me identity verification"
description: "Configuration schema for the ID.me community verification provider."
tags: "sandbox mode, checkout, oauth redirects, auto apply coupons"
daPath: "/checkout/identity/idme"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "6eb5029"
    lastContentCommit: "fc749dd"
---

# ID.me identity verification

ID.me verifies that a customer belongs to a group (such as military, medical workers, nurses, first responders, or teachers) so the storefront can grant group-based discounts. Verification uses OAuth 2.0: the customer is sent to ID.me to confirm their status, and on success the API applies a configured coupon code to the cart. See [Coupons](/coupons) and [Estimates and cart totals](/estimates) for how the resulting coupon is applied at checkout.

Configuration is stored in the secrets store as `identity-idme.json`. See the [secrets store guide](/checkout/secrets) for how to write it and how country/locale resolution works.

## Writing the configuration

```bash
curl -X PUT "https://api.adobecommerce.live/{org}/sites/{site}/secrets/identity-idme.json" \
  -H "Authorization: Bearer {your-admin-api-key}" \
  -H "Content-Type: application/json" \
  -d '{
    "clientId": "{idme-client-id}",
    "clientSecret": "{idme-client-secret}",
    "couponCode": "IDME_VERIFIED",
    "redirectUri": "https://api.adobecommerce.live/{org}/sites/{site}/identity/idme/callback",
    "scopes": "military medical nurse responder teacher"
  }'
```

## Schema

### Required fields

| Field | Type | Description |
|-------|------|-------------|
| `clientId` | string | OAuth 2.0 client ID issued by ID.me |
| `clientSecret` | string | OAuth 2.0 client secret issued by ID.me. Treat as a secret |
| `couponCode` | string | Coupon code applied to the cart when verification succeeds |
| `redirectUri` | string (HTTPS) | Exact redirect URI registered with ID.me. Must match the value sent in the authorization request, or ID.me rejects it |

### Optional fields

| Field | Type | Description |
|-------|------|-------------|
| `scopes` | string | Space- or comma-separated ID.me group scopes requested at authorization. Defaults to the standard retail groups when omitted |
| `sandbox` | boolean | When `true`, directs ID.me calls to the sandbox environment. Must be `false` or omitted in production |
| `apiBase` | string (HTTPS) | API base URL override. When set, takes precedence over the sandbox/production defaults. No trailing slash |

## Next steps

- [Coupons guide](/coupons): How the applied coupon code is defined
- [Estimates and cart totals](/estimates): How the coupon affects cart totals
- [Secrets store](/checkout/secrets): Writing and resolving credentials
- [Checkout overview](/checkout/overview): How identity verification fits in