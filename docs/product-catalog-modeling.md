---
editorial:
  audience: "Developers and solution architects modeling product catalogs in the Product Bus"
  type: "explanation"
  goal: "Choose between standalone, variant, and bundle modeling and predict how each choice affects rendering, JSON-LD, and checkout"
  success: "The reader can write a valid record for each pattern and state that checkout resolves bundle components while generated JSON-LD does not list them"
title: "Product catalog modeling"
description: "Model standalone products, products with variants, and bundle compositions in the Product Bus."
tags: "checkout behavior, structured data, json-ld"
daPath: "/product-catalog-modeling"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.49.1"
    lastReviewedCommit: "6d14d58"
    lastContentCommit: "326cbff"
  helix-product-pipeline:
    version: "v2.9.1"
    lastReviewedCommit: "893adf9"
    lastContentCommit: "893adf9"
---

# Product catalog modeling

The Product Bus uses one unified product schema, [`ProductBusEntry`](/schema-reference#productbusentry), rather than mutually exclusive product types. The structures in a record determine its model and, for bundles, its checkout behavior.

The optional `type` field is a descriptive label, such as `simple`, `configurable`, or `bundle`. Use it for storefront presentation or external systems; Edge Commerce does not use it to select a schema shape or resolve bundles at checkout.

## Modeling patterns

### Standalone products

A standalone product has no `variants` array and no non-empty `bundleItems` array. Its SKU and price identify the purchasable item.

```json
{
  "sku": "BLENDER-500",
  "path": "/products/blender-500",
  "name": "Blender 500",
  "price": {
    "final": "199.00",
    "currency": "USD"
  }
}
```

### Products with variants

A `variants` array represents multiple purchasable SKU and option combinations under one parent product. The parent can declare available `options`; each variant specifies its selected values.

The Product Pipeline renders each variant as an Offer in automatically generated JSON-LD, without requiring `type: "configurable"`.

This product has two purchasable color variants and no `type`:

```json
{
  "sku": "TUMBLER-20OZ",
  "path": "/products/tumbler-20oz",
  "name": "20 oz tumbler",
  "price": { "final": "24.00", "currency": "USD" },
  "options": [
    {
      "id": "color",
      "label": "Color",
      "values": [{ "value": "Red" }, { "value": "Black" }]
    }
  ],
  "variants": [
    {
      "sku": "TUMBLER-20OZ-RED",
      "name": "20 oz tumbler - Red",
      "url": "https://www.example.com/products/tumbler-20oz?color=red",
      "images": [{ "url": "https://cdn.example.com/tumbler-red.jpg" }],
      "price": { "final": "24.00", "currency": "USD" },
      "options": [{ "id": "color", "value": "Red" }]
    },
    {
      "sku": "TUMBLER-20OZ-BLACK",
      "name": "20 oz tumbler - Black",
      "url": "https://www.example.com/products/tumbler-20oz?color=black",
      "images": [{ "url": "https://cdn.example.com/tumbler-black.jpg" }],
      "price": { "final": "24.00", "currency": "USD" },
      "options": [{ "id": "color", "value": "Black" }]
    }
  ]
}
```

For complete field definitions, see [ProductBusVariant](/schema-reference#productbusvariant) and [ProductBusOption](/schema-reference#productbusoption).

### Bundle compositions

A bundle has a non-empty `bundleItems` array. Each entry defines a component fulfilled and evaluated for tax as part of the parent product. The shopper adds the parent to the cart, and its line price is charged. See [Checkout behavior](#checkout-behavior) for component resolution and pricing requirements.

You can label the product with `type: "bundle"`, but `bundleItems` defines its composition. An empty array is accepted as product data but is not processed as a bundle at checkout.

Bundles can also have variants. For example, a parent can offer a color selection that determines its components; bundle composition and product variants are not mutually exclusive.

#### Simple components

A simple component provides its own SKU and price. Its `price.final` uses the parent line item's currency.

```json
{
  "sku": "STARTER-KIT",
  "path": "/products/starter-kit",
  "name": "Starter kit",
  "type": "bundle",
  "price": {
    "final": "120.00",
    "currency": "USD"
  },
  "bundleItems": [
    {
      "sku": "BLENDER-500",
      "name": "Blender 500",
      "price": { "final": "100.00" }
    },
    {
      "sku": "RECIPE-BOOK",
      "name": "Recipe book",
      "price": { "final": "20.00" }
    }
  ]
}
```

#### Configurable components

A configurable component supplies a `variants` array instead of a fixed SKU. Each component variant declares option pairs. At order preview, the service matches those pairs against the parent line item's `selectedOptions`; exactly one component variant must match.

This bundle has its own color variants. It always includes a blender and selects a cup in the chosen color. Parent product variant options use `value`; nested component variant options use `name` to match the order item's selected value.

```json
{
  "sku": "STARTER-KIT",
  "path": "/products/starter-kit",
  "name": "Starter kit",
  "type": "bundle",
  "price": { "final": "120.00", "currency": "USD" },
  "options": [
    {
      "id": "color",
      "label": "Color",
      "values": [{ "value": "Red" }, { "value": "Black" }]
    }
  ],
  "variants": [
    {
      "sku": "STARTER-KIT-RED",
      "name": "Starter kit - Red",
      "url": "https://www.example.com/products/starter-kit?color=red",
      "images": [],
      "price": { "final": "120.00", "currency": "USD" },
      "options": [{ "id": "color", "value": "Red" }]
    },
    {
      "sku": "STARTER-KIT-BLACK",
      "name": "Starter kit - Black",
      "url": "https://www.example.com/products/starter-kit?color=black",
      "images": [],
      "price": { "final": "120.00", "currency": "USD" },
      "options": [{ "id": "color", "value": "Black" }]
    }
  ],
  "bundleItems": [
    {
      "sku": "BLENDER-500",
      "name": "Blender 500",
      "price": { "final": "100.00" }
    },
    {
      "variants": [
        {
          "sku": "CUP-RED",
          "name": "Red cup",
          "price": { "final": "20.00" },
          "options": [{ "id": "color", "name": "Red" }]
        },
        {
          "sku": "CUP-BLACK",
          "name": "Black cup",
          "price": { "final": "20.00" },
          "options": [{ "id": "color", "name": "Black" }]
        }
      ]
    }
  ]
}
```

For red, the storefront sends the parent variant and selected option, not resolved component lines:

```json
{
  "sku": "STARTER-KIT-RED",
  "path": "/products/starter-kit",
  "quantity": 1,
  "price": { "final": "120.00", "currency": "USD" },
  "selectedOptions": [{ "id": "color", "value": "Red" }]
}
```

The service resolves the second component to `CUP-RED`. The component prices, `100.00` and `20.00`, sum to the parent line price of `120.00`.

For complete shapes, see [BundleItem](/schema-reference#bundleitem), [BundleItemVariant](/schema-reference#bundleitemvariant), and [SelectedOption](/schema-reference#selectedoption).

## Checkout behavior

Storefronts submit the bundle parent as the order item. They must not calculate or submit component lines: the service resolves them from the current Product Bus entry, replacing any client-supplied nested `bundleItems`.

Resolved component prices must sum to the parent order item's `price.final`. Each component inherits the parent's quantity and currency.

Order previews and created orders retain the resolved lines under the bundle parent. These nested lines are not additional chargeable items. See [OrderItem](/schema-reference#orderitem) and [Estimates and cart totals](/estimates) for order and estimate response shapes.

## Rendering and structured data

Bundle composition is available in Product Bus JSON, but the Product Pipeline does not expand it in automatic JSON-LD. The parent receives the same Product and Offer markup as other products, without listing `bundleItems` or component prices.

Use the `jsonld` override only when another structured-data consumer needs a different JSON-LD document. It does not change the Product Bus model or checkout resolution. See [JSON-LD structured data](/rendering-guide#json-ld-structured-data) for generated output and override behavior.

## Next steps

- [Schema reference](/schema-reference#productbusentry): Review the complete Product Bus and order field definitions
- [Data ingestion](/data-ingestion): Load product records into the Product Bus
- [Rendering guide](/rendering-guide): Understand product-page and JSON-LD output
- [Estimates and cart totals](/estimates): Preview tax, shipping, and discounts before order creation