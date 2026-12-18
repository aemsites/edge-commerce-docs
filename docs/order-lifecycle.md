---
editorial:
  audience: "Storefront developers and solution architects implementing checkout"
  type: "explanation"
  goal: "Explain the sequence of estimate, preview, order creation, payment, and retrieval calls, the order states, and the safeguards that keep totals and payments consistent"
  success: "The reader can order the API calls for a guest checkout, name the order state after each step, and explain why the estimate token and idempotency keys are required"
title: "Order lifecycle"
description: "How carts become orders, payments, confirmations, and journal entries."
tags: "estimate tokens, email, safeguards, order states, idempotency, guest checkout, customer order history, recaptcha, friendly order ids, discount allocation, replay safety, checkout failure outcomes, coupon stacking, coupon usage, paypal express, session capabilities, catalog promotions, bundle composition, promotion testing, simulateDate, callback URLs"
daPath: "/orders/lifecycle"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.2"
    lastReviewedCommit: "318682a"
    lastContentCommit: "318682a"
---

# Order lifecycle

The Edge Commerce API supports guest and authenticated checkout. Cart estimates help the shopper make choices; preview calculates the selected order and returns a signed estimate token; order creation persists a `pending` order. Payment starts only after that order exists.

This guide explains those handoffs, the resulting order states, and the safeguards that keep previewed totals and payment attempts consistent.

## Which API to call when

Choose the call for the checkout decision being made:

| Shopper or system moment | Call this API | Role in the lifecycle |
|--------------------------|---------------|-----------------------|
| Shopper is editing the cart, address, coupon, or shipping selection | `POST /{org}/sites/{site}/estimate/{estimateType}` | Calculates provisional estimates for cart updates |
| Shopper has selected shipping and is ready to place the order | `POST /{org}/sites/{site}/orders/preview` | Validates the selected cart and returns an [`estimateToken`](#estimate-tokens) carrying tax, shipping, and discounts |
| Shopper submits the order | `POST /{org}/sites/{site}/orders` | Persists the cart and verified estimates as a `pending` order |
| Shopper starts payment | `POST /{org}/sites/{site}/orders/{orderId}/payments` | Starts the provider flow for a pending order |
| Shopper confirms an approved PayPal order-review payment | `POST /{org}/sites/{site}/orders/{orderId}/payments/confirm` | Processes the approved payment and returns a completed, pending, or failed result |
| Shopper abandons an approved PayPal order-review payment | `POST /{org}/sites/{site}/orders/{orderId}/payments/cancel` | Cancels the unconfirmed payment and moves the order to `payment_cancelled` |
| Provider returns the payment result | Provider callback routes | Handles the provider return and updates the order as appropriate |
| Customer, admin, or integration needs one order | `GET /{org}/sites/{site}/orders/{orderId}` | Retrieves an order by full or friendly ID |
| Admin or integration needs order reporting | `GET /{org}/sites/{site}/orders` | Lists orders by time range or state |
| Integration needs to attach metadata | `PATCH /{org}/sites/{site}/orders/{orderId}/custom` | Sets or removes custom order fields |

Use estimates while the cart changes, preview the selected cart before submission, and create the order with that preview's token. Then initiate payment. PayPal order review adds an explicit confirmation or cancellation after buyer approval.

## Lifecycle summary

| Step | API | Role in lifecycle | Authentication |
|------|-----|-----------------|----------------|
| Cart estimate | `POST /{org}/sites/{site}/estimate/{estimateType}` | Calculates provisional cart totals | Not required |
| Order preview | `POST /{org}/sites/{site}/orders/preview` | Returns selected-order totals and an [`estimateToken`](#estimate-tokens) | Optional; guests can be reCAPTCHA-gated when enabled |
| Order creation | `POST /{org}/sites/{site}/orders` | Persists a `pending` order | Optional; guests can be reCAPTCHA-gated when enabled |
| Payment initiation | `POST /{org}/sites/{site}/orders/{orderId}/payments` | Starts payment for a pending order | Optional |
| PayPal order-review confirmation | `POST /{org}/sites/{site}/orders/{orderId}/payments/confirm` | Processes the approved payment and reports its result | Optional |
| PayPal order-review cancellation | `POST /{org}/sites/{site}/orders/{orderId}/payments/cancel` | Cancels an approved but unconfirmed payment | Optional |
| Payment callback or wallet result | Provider callback routes | Handles the payment result and order state | Provider-controlled |
| Order lookup | `GET /{org}/sites/{site}/orders/{orderId}` | Retrieves one order | Required |
| Order listing | `GET /{org}/sites/{site}/orders` | Lists site orders | Admin or service token with `orders:list` |
| Custom data update | `PATCH /{org}/sites/{site}/orders/{orderId}/custom` | Adds integration metadata after creation | Required |

## Order states

| State | Meaning |
|-------|---------|
| `pending` | The order exists and can accept a new payment initiation |
| `payment_processing` | A payment is in progress: the API is waiting for a redirect provider's return or cancel callback, or processing a synchronous wallet charge |
| `payment_requires_confirmation` | The buyer approved a PayPal order-review payment; the storefront must confirm or cancel it |
| `payment_pending` | Payment was accepted but has not settled yet; the order awaits a settlement update |
| `payment_completed` | Payment processing completed successfully |
| `payment_cancelled` | The buyer cancelled, the provider declined, fraud evaluation failed, or another failure ended the payment flow |

Only `pending` orders accept a new payment initiation. Reuse the same idempotency key when retrying an initiation: a stored result is replayed even if the order has since left `pending`.

## Example checkout sequence

This guest example assumes a configured site with the illustrated product, shipping method, coupon, and payment provider. Replace the sample catalog and configuration values with your site's values. Responses are illustrative excerpts, not results from an executed checkout.

If reCAPTCHA is enabled for the site, obtain the appropriate token for each preview or creation action and send it in `X-Recaptcha-Token`. No signed-in customer session is required for these guest checkout calls.

### 1. Estimate available shipping methods

Call `POST /estimate/shipping` while the shopper edits the cart or address. Use [Places and address validation](/places) first if the storefront needs autocomplete or postal validation.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/estimate/shipping" \
  -H "Content-Type: application/json" \
  -d '{
    "country": "US",
    "locale": "en-US",
    "shipping": {
      "country": "US",
      "state": "CA"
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
    "couponSource": "manual"
  }'
```

Let the shopper select one of the returned rate IDs. In this example, `SAVE10` is an eligible fixed $10 coupon; it does not make shipping free.

```json
{
  "rates": [
    {
      "id": "standard-us",
      "label": "Standard shipping",
      "rate": "8.95",
      "currency": "USD"
    }
  ],
  "discounts": [
    { "id": "coupon:SAVE10", "name": "Save 10", "type": "fixed", "amount": 10 }
  ]
}
```

### 2. Preview the selected order

After shipping selection, call `POST /orders/preview` with the selected method and checkout details. Use the returned totals for order review and keep the [`estimateToken`](#estimate-tokens) for creation.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/orders/preview" \
  -H "Content-Type: application/json" \
  -H "X-Recaptcha-Token: {recaptcha-token}" \
  -d '{
    "country": "us",
    "locale": "en-US",
    "customerTimezone": "America/Los_Angeles",
    "paymentMethod": "card",
    "checkoutFlow": "standard",
    "entryPoint": "cart",
    "customer": {
      "email": "jane@example.com",
      "firstName": "Jane",
      "lastName": "Doe"
    },
    "shipping": {
      "name": "Jane Doe",
      "email": "jane@example.com",
      "address1": "123 Market St",
      "city": "San Francisco",
      "state": "CA",
      "zip": "94105",
      "country": "US"
    },
    "shippingMethod": { "id": "standard-us" },
    "items": [
      {
        "sku": "BLENDER-RED",
        "path": "/us/en/products/blender-pro-500",
        "quantity": 1,
        "price": { "final": "99.99", "currency": "USD" }
      }
    ],
    "couponCode": "SAVE10",
    "couponSource": "manual"
  }'
```

The server calculates discounts and tax. The excerpt below shows a $99.99 merchandise subtotal, a $10 coupon allocation, $7.42 tax, and $8.95 shipping, giving a $106.36 total. Tax and shipping depend on site configuration and the submitted order.

```json
{
  "subtotal": "99.99",
  "taxAmount": "7.42",
  "shippingMethod": {
    "id": "standard-us",
    "label": "Standard shipping",
    "rate": "8.95",
    "currency": "USD"
  },
  "discounts": [
    { "id": "coupon:SAVE10", "name": "Save 10", "type": "fixed", "amount": 10 }
  ],
  "total": "106.36",
  "lineItems": [
    {
      "sku": "BLENDER-RED",
      "path": "/us/en/products/blender-pro-500",
      "quantity": 1,
      "price": { "final": "99.99", "currency": "USD" },
      "discounts": [
        { "id": "coupon:SAVE10", "amount": "10.00" }
      ]
    }
  ],
  "estimateToken": "{estimate-token}"
}
```

For multiple coupon codes, the API makes a best-effort selection under the site's stacking rules and reports outcomes in `couponStatus`. It does not guarantee the lowest total across overlapping promotions. A coupon may use a compatible promotional or non-promotional price for its calculation while the line keeps its lowest charged promotion price. If all otherwise eligible lines block the coupon and no alternative price produces savings, an array input reports `rejected_not_combinable_with_promotion`; a single-string input fails preview instead.

For bundles, component discount allocations break down the parent allocation. Use either the parent or component allocations to calculate effective prices; never subtract both.

### 3. Create the order with the estimate token

Submit to the same organization and site used for preview. Keep the customer, shipping, items, coupon selection, selected shipping method, and checkout context consistent with the reviewed order, and add the returned token. Re-preview if a change could affect totals or eligibility, even when that field is not checked by the token.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/orders" \
  -H "Content-Type: application/json" \
  -H "X-Recaptcha-Token: {recaptcha-token}" \
  -d '{
    "country": "us",
    "locale": "en-US",
    "customerTimezone": "America/Los_Angeles",
    "paymentMethod": "card",
    "checkoutFlow": "standard",
    "entryPoint": "cart",
    "customer": {
      "email": "jane@example.com",
      "firstName": "Jane",
      "lastName": "Doe"
    },
    "shipping": {
      "name": "Jane Doe",
      "email": "jane@example.com",
      "address1": "123 Market St",
      "city": "San Francisco",
      "state": "CA",
      "zip": "94105",
      "country": "US"
    },
    "shippingMethod": { "id": "standard-us" },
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
    "estimateToken": "{estimate-token}"
  }'
```

Check that the response contains `order.id` and `state: "pending"`. Retain the returned full or friendly ID for payment; creation has not charged the shopper.

```json
{
  "order": {
    "id": "{full-order-id}",
    "friendlyId": "{friendly-order-id}",
    "state": "pending",
    "country": "us",
    "locale": "en-US"
  }
}
```

### 4. Initiate payment

Use the returned order ID to start payment. Generate an `idempotencyKey` for the attempt and reuse it if the request must be retried.

```bash
curl -X POST "https://api.adobecommerce.live/{org}/sites/{site}/orders/{orderId}/payments" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": "chase",
    "paymentMethod": "card",
    "idempotencyKey": "checkout-7f5c4b9a"
  }'
```

For `paypal-express`, first create a PayPal session. Pass its returned PayPal order ID and session capability as `paypalOrderId` and `paypalSessionToken`; the capability is required and bound to that PayPal order.

For a redirect result, follow `redirectUrl`. This starts the provider flow; it is not proof that payment completed.

```json
{
  "status": "requires_action",
  "action": "redirect",
  "redirectUrl": "https://provider.example/checkout/session"
}
```

## Estimate before creating an order

Use the estimate APIs for provisional cart decisions: products, quantities, address, shipping country, coupons, and shipping selection. See [Estimates and cart totals](/estimates) for examples and discount behavior.

`POST /estimate/{estimateType}` supports four modes:

| Estimate type | When to call it | What it returns |
|---------------|-----------------|-----------------|
| `tax` | An address changes and you need a tax rate | Tax estimate for the supplied address |
| `shipping` | The shopper needs shipping choices | Available rates, adjusted for eligible free-shipping discounts |
| `price` | Products, quantities, or coupon selection change | Promotions, coupons, automatic-rule discounts, line allocations, and free-item grants |
| `order` | You need totals for one or more shipping methods | Per-method subtotal, tax, shipping, discounts, and total |

These calls support cart pages, shipping selection, and wallet address callbacks. They neither persist an order nor issue the token that locks the selected-order estimate.

## Preview the selected order

Call `POST /orders/preview` once the shopper selects shipping and is ready to submit. Preview validates the cart, applies eligible merchandise discounts before tax, and calculates totals for the selected method. Its signed `estimateToken` carries those results into order creation without recalculating them.

For non-production promotion testing, use the `simulateDate` query parameter on preview, such as `POST /orders/preview?simulateDate={iso-timestamp}`. It applies only in `dev`, `ci`, or `stage` with the site's base configuration set to `timeTravel.enabled: true` and a valid ISO 8601 value; otherwise it is silently ignored. It does not apply in production or `next`. When applied, preview returns `simulatedAt` in its JSON body and includes that timestamp in the token's estimates. Order creation preserves those estimates through the token; repeating `simulateDate` on creation does not select its pricing timestamp.

Preview:

- Validates the request and requires an available `shippingMethod.id`.
- Checks item prices against product data, unless price-consistency rejection is disabled in site configuration, and validates country availability.
- Evaluates catalog promotions, coupons, automatic cart rules, and selected shipping before calculating tax on discount-reduced merchandise values.
- Evaluates conditional catalog promotions against paid lines and checks requested free items against the resulting grants.
- Accepts a coupon string or an array. Multiple-code selection respects the site's applicable-coupon limit and stacking rules, without priority based on coupon source. Selection is best-effort, not a guarantee of the lowest total.
- Reports array-input outcomes in `couponStatus`: `applied`, `rejected_invalid`, `rejected_not_combinable`, or `rejected_not_combinable_with_promotion`. A validation failure for a single-string coupon fails the request.
- Treats `couponSource: "auto"` as storefront auto-flow input for manual-entry validation, not as a selection priority.
- Allocates discounts to lines and bundle components without exceeding their taxable value. A configured per-line coupon cap limits coupon discounts, not automatic-rule discounts or catalog markdowns.
- Returns totals, line items, and applicable server-calculated discount allocations. The tax calculation and persisted allocations use the same reduced merchandise values.
- Signs the selected tax, shipping method, discounts, free-item grants, and bundle composition into the estimate token.

Guest preview can be reCAPTCHA-gated when `recaptcha.enabled` is configured. See [reCAPTCHA verification](/checkout/recaptcha) and [Site configuration](/configuration/site#recaptcha-settings).

## Create the order

After preview succeeds and the shopper accepts its totals, call `POST /orders` with the token. Creation persists the order; it does not initiate payment.

`couponCode` accepts a string or array, and `couponSource` accepts one value or an index-aligned array. Preserve the preview's coupon inputs. With a valid token, creation uses the locked discounts rather than re-evaluating coupon eligibility. Preview reports array-input rejections through `couponStatus`; a single-string validation failure stops preview. For simulated promotion testing, pass the preview token to preserve its simulated estimates, rather than relying on a creation-time query parameter.

Guest creation is supported. Authenticated callers need `orders:write` for the organization and site. Customer-scoped callers must use their own email address; a different address is rejected with `ADOBE_COMMERCE_CUSTOMER_EMAIL_MISMATCH`.

At creation, the API:

- Validates the order schema.
- Checks current item prices and countries when no estimate token is supplied; with a token, it uses the pricing validated during preview.
- Verifies a supplied token's signature, expiry, organization, site, and selected request inputs.
- Checks free-item quantities against the token's approved grants and rejects unauthorized free items.
- Creates or associates the customer profile as needed.
- Sets `customerType` to `registered` for an authenticated human caller with an email, or `guest` for unauthenticated and service-token checkout.
- Sets `customerCreated` to `true` when checkout creates a new customer profile, otherwise `false`.
- Persists the order in `pending` state.
- Copies trusted line discount allocations from the verified token onto the stored items.
- Records the initial order history entry.

The response is `{ "order": { ... } }`. `customerType` and `customerCreated` come from server-side authentication and customer-profile context; clients cannot set them.

### Price and bundle validation

Preview accepts the stored product price or a matching active catalog-promotion price, subject to the site's price-consistency configuration. Tokenless creation checks the submitted item price against current product or active promotion data. With a valid token, creation retains the previewed pricing even if a catalog promotion starts or ends between the two calls.

Bundle composition is also checked against the previewed snapshot, including resolved components, component prices, and tax classifications. A change causes a consistency error rather than silently changing the bundle's price or tax basis under the old totals.

On a bundle mismatch, discard the old token, preview the current cart again, show the refreshed totals, and retry creation with the new token. Use the same recovery for an invalid, expired, or mismatched estimate token.

## Estimate tokens

An `estimateToken` is an opaque, signed value returned by `POST /orders/preview`. It carries the preview's selected-method estimate and binds selected request inputs to the subsequent creation call for the same organization and site.

The token protects the handoff, not every field in the checkout request. Creation verifies the signed estimates and compares the selected inputs; it does not recalculate locked prices or coupons against the current promotion window.

| Token-bound information | Why it matters |
|-------------------------|----------------|
| Organization and site | Rejects a token issued for another organization or site |
| Selected shipping-method ID | Prevents changing the selected method under the previewed estimate |
| Tax result | Carries the tax result calculated during preview |
| Discounts and free-item grants | Carries approved discounts, allocations, and free-item quantities |
| Payment method and checkout context | Checks `paymentMethod`, `checkoutFlow`, and `entryPoint` |
| Selected cart and location inputs | Checks ordered item inputs, coupon codes, shipping country, state, and postal prefix |

Item checks include SKU, product path, quantity, final and regular price, and supplied weight and selected options. The token does not check every customer or address field. Preserve the reviewed checkout details and re-preview whenever a change could affect coupon eligibility or tax; token acceptance alone does not establish that those details were re-evaluated. Preserve `couponSource` as checkout guidance, not because it is token-bound.

For bundles, creation compares the resolved components, component prices, and tax classifications with the token's previewed composition. A catalog change to those values requires a new preview.

Treat the token as opaque: do not parse or modify it, or use it as display data. Render the review screen from preview's response fields and pass the token unchanged to creation.

Request a new preview when the shopper changes anything that can affect totals or eligibility:

- Products or quantities
- Shipping address or shipping country
- Selected shipping method
- Coupon code or coupon source
- Customer email when discounts or limits depend on identity
- Payment method, checkout flow, or entry point when tax or provider rules depend on them
- Bundle contents, component selections, or catalog data used for bundle prices or tax classifications

Invalid or expired tokens return HTTP 400 with `ADOBE_COMMERCE_VALIDATION_FAILED`. A different organization, site, or token-checked input returns HTTP 400 with `ADOBE_COMMERCE_CONSISTENCY_MISMATCH` and `details.field: "estimateToken"`. Changed bundle composition also returns a consistency mismatch. Re-preview for the current organization and site, show the new totals, and retry creation with the new token.

## Initiate payment

Call `POST /orders/{orderId}/payments` for an existing `pending` order. The API derives the payable amount from the stored order and its estimates; it does not accept a client-controlled charge amount or reprice the cart.

Payment request fields:

| Field | Description |
|-------|-------------|
| `provider` | Required provider name, such as `chase`, `paypal`, `affirm`, `chase-wallet`, or `paypal-express` |
| `paymentMethod` | Required storefront-selected payment method |
| `idempotencyKey` | Required client-generated key; reuse it for retries of the same attempt |
| `fraudToken` | Optional fraud-provider browser token |

For `paypal-express`, also send `paypalOrderId` and `paypalSessionToken` from session creation. A missing, invalid, expired, or differently bound capability is rejected with HTTP 403.

Guest initiation is supported. State checks, idempotency, provider configuration checks, attempt limits, and configured fraud evaluation constrain payment attempts. A new idempotency key does not bypass the requirement that an order be `pending`.

See [Payments overview](/checkout/payments/overview) for provider-specific requests and actions.

## Payment result handling

Redirect-based initiation moves an order to `payment_processing` and returns the provider action. Successful-payment handling verifies the provider result before completing the order. Cancellation callbacks and the PayPal review handoff have different behavior; a browser return alone is not payment confirmation.

PayPal Express checks the approved PayPal status and amount against the stored order before capture. A mismatch cancels the flow without capturing payment.

PayPal order review can be enabled independently for standard and express checkout. Approval then moves the order to `payment_requires_confirmation` instead of immediately processing capture. Standard redirect checkout sends the shopper to the configured review page. Express returns a `review` action without a review URL or redirect, so the storefront handles navigation. Display the final review and call `POST /orders/{orderId}/payments/confirm` to process the approved payment, or `POST /orders/{orderId}/payments/cancel` if the shopper abandons it.

Confirmation requires an idempotency key. Concurrent confirmations are serialized; same-key retries replay a stored result or receive a retryable response while confirmation is in progress. Concurrent-confirmation conflicts, confirmation-claim write failures, and transient capture errors can return retryable HTTP 503. A non-retryable failed confirmation returns `checkoutFailure: "retry"` or `"contact_support"`, with `cancelled: true` when the order was cancelled. The result can also be `pending`, so do not treat every successful HTTP response as completed payment.

Failed orders expose the customer-safe outcome at `order.payment.checkoutFailure`. `retry` covers authorization-stage declines and capture errors; `contact_support` covers other terminal failures. Successful orders and buyer cancellations have no failure outcome. Technical provider and fraud reasons remain in the admin-only journal rather than customer-readable failure fields.

Use the outcome to choose storefront messaging and recovery. If the order is `payment_cancelled`, a retry message does not authorize a new payment initiation on that order: restart checkout rather than retrying its confirmation indefinitely.

Configure an HTTPS `reviewUrl` when order review is enabled for either flow. For standard redirect checkout, the API appends `orderId` as a query parameter. Express navigation remains the storefront's responsibility.

Wallet and direct-charge flows can finish during initiation, without a browser redirect. This does not always mean they skip `payment_processing`: Chase Wallet records that state while charging, whereas PayPal Express can complete inline without it.

Some PayPal payments can be accepted before settlement. These payments move the order to `payment_pending`; the order is completed after a settlement update.

After payment completes, coupon usage is recorded only for contributing coupons: those with a positive applied discount or free shipping that covers the selected method. Rejected coupons, zero-contribution coupons, and free-shipping coupons that do not cover that method consume no usage. Usage-update failures do not change the payment result.

Provider callbacks guard against replay and do not move a terminal order backward.

## Retrieve and list orders

Use `GET /orders/{orderId}` with `orders:read` to retrieve one order by full or friendly ID. Non-admin, non-service callers can read only their own order, matched by customer email.

Site-wide listing uses `GET /orders` and requires `orders:list`. Admin sessions have this permission, and it can be granted to [service tokens](/authentication/service-tokens); customer sessions do not have it. Optional site-list filters are:

| Query parameter | Description |
|-----------------|-------------|
| `since` | Inclusive lower `updatedAt` bound in ISO 8601 format; also selects the first UTC creation day scanned. Omitted: scan from 30 days ago, without a lower `updatedAt` bound |
| `until` | Inclusive upper `updatedAt` bound in ISO 8601 format; also selects the last UTC creation day scanned. Omitted: scan through today, without an upper `updatedAt` bound |
| `state` | Current order state |

The response is not paginated. The API scans orders created on each UTC day in the scan range, keeps the latest snapshot of each order, and then applies the supplied `updatedAt` bounds. An order created before the first scanned day is excluded even if it was updated inside the requested range.

Customer history is a separate call, `GET /customers/{email}/orders`, requiring `orders:read` and authorization for that email, organization, and site. A customer's own history excludes `payment_cancelled` orders and excludes `pending`, `payment_processing`, and `payment_requires_confirmation` orders older than 30 minutes. Admins listing another customer and service tokens receive the full history. Individual order lookups are not subject to this history filter. See [Customers and account data](/customers).

## Update custom order data

Use `PATCH /orders/{orderId}/custom` to attach integration metadata after creation.

Send a flat object: a string sets or replaces a key, and `null` removes it. Each key and string value is limited to 2048 characters.

The endpoint requires `orders:custom:write`; `orders:write` alone is insufficient. Use the dedicated permission when an integration needs to annotate orders without broader order-management access.

See [Service tokens](/authentication/service-tokens) for scoped automation credentials.

## Order journal

Order state transitions are written to an internal order journal for admin and operations tooling; it is not a public storefront API.

## Order confirmation email

Order confirmation email is queued after payment completion. Branding and sender settings come from [Site configuration](/configuration/site#email-settings). See [Transactional email](/emails#order-confirmation-email-flow) for templates, variables, and send outcomes.

For automation that sends transactional emails directly, use a service token with `emails:send` and destination scopes covering every recipient address. See [Service tokens](/authentication/service-tokens#email-destination-scopes).

## Safeguards

The storefront drives checkout, but it does not control the signed estimates or payable amount:

- Guest preview and creation can be reCAPTCHA-gated when enabled; guest payment initiation is supported.
- Preview validates item prices subject to site configuration and checks country availability. Creation verifies a supplied token, or checks current prices and countries without one.
- Catalog-promotion prices are resolved from server-side product data. Token-backed orders retain the previewed pricing rather than re-evaluating the current promotion window.
- Tokens bind the organization, site, selected request inputs, bundle composition, and approved free-item grants. Changed bundle components, component prices, or tax classifications require a new preview.
- Customer-scoped authenticated creation rejects a different customer email with `ADOBE_COMMERCE_CUSTOMER_EMAIL_MISMATCH`.
- Payment initiation uses stored totals, not a client-supplied charge amount.
- Only `pending` orders accept a new payment initiation.
- PayPal Express requires a capability bound to the PayPal order and checks the approved amount before capture.
- PayPal order-review confirmation requires an idempotency key and processes only an order still awaiting confirmation, apart from replaying a completed result.
- Reusing an attempt's idempotency key allows stored-result replay rather than starting a new attempt.
- Successful-payment processing verifies provider results; callbacks also guard against replay.
- Requests with a declared body larger than 10 MiB are rejected with HTTP 413 before body processing.
- Service tokens can carry narrow order permissions for automation.

## Related configuration

| Need | Documentation |
|------|---------------|
| Enable reCAPTCHA for guest checkout | [Site configuration](/configuration/site#recaptcha-settings) |
| Store payment, tax, fraud, or reCAPTCHA credentials | [Secrets store](/checkout/secrets) |
| Configure payment providers | [Payments overview](/checkout/payments/overview) |
| Configure email branding and senders | [Site configuration](/configuration/site#email-settings) |
| Author OTP and order confirmation email templates | [Transactional email](/emails) |
| Create automation tokens | [Service tokens](/authentication/service-tokens) |
| Manage customer profiles, addresses, and customer order lookup | [Customers and account data](/customers) |

## Next steps

- [Checkout overview](/checkout/overview): Understand provider groups and checkout flows
- [Estimates and cart totals](/estimates): Calculate tax, shipping, discounts, and cart totals
- [Places and address validation](/places): Add autocomplete and address validation
- [Payments overview](/checkout/payments/overview): Handle payment initiation and provider actions
- [Customers and account data](/customers): Manage profiles, addresses, and customer orders
- [Site configuration](/configuration/site): Configure authentication, reCAPTCHA, email, and friendly IDs
- [API reference](/api-reference): Check endpoint contracts
