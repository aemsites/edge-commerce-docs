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
    lastReviewedCommit: "f8030ce"
    lastContentCommit: "326cbff"
  helix-product-pipeline:
    version: "v2.9.1"
    lastReviewedCommit: "893adf9"
    lastContentCommit: "893adf9"
---

# Product catalog modeling

The Product Bus uses one unified schema, [`ProductBusEntry`](/schema-reference#productbusentry), rather than mutually exclusive product types. A record's structures determine its model and bundle checkout behavior.

The optional `type` field is a descriptive label, such as `simple`, `configurable`, or `bundle`, for storefront presentation or external systems. Edge Commerce does not use it to select a schema shape or resolve bundles at checkout.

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

A `variants` array of [ProductBusVariant](/schema-reference#productbusvariant) records groups purchasable SKU and option combinations under one parent. The parent can declare available [options](/schema-reference#productbusoption); each variant specifies its selected values.

The Product Pipeline generates a JSON-LD Offer for each variant without requiring `type: "configurable"`.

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

### Bundle compositions

A bundle has a non-empty `bundleItems` array. Each entry defines a component fulfilled and evaluated for tax as part of the parent product. The shopper adds the parent to the cart, and its line price is charged. See [Checkout behavior](#checkout-behavior) for component resolution and pricing requirements.

You can label the product with `type: "bundle"`, but `bundleItems` defines its composition. An empty array is accepted as product data but is not processed as a bundle at checkout.

Bundles can also have variants—for example, a parent color selection can determine its components. The two structures are not mutually exclusive.

#### Simple components

A simple component provides its own SKU and price. Its `price.final` uses the parent line item's currency; see [BundleItemPrice](/schema-reference#bundleitemprice).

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

A configurable component supplies a `variants` array of [BundleItemVariant](/schema-reference#bundleitemvariant) records instead of a fixed SKU. Each declares [option pairs](/schema-reference#bundleitemvariantoption). At order preview, the service matches these against the parent line item's `selectedOptions` ([SelectedOption](/schema-reference#selectedoption)); exactly one component variant must match.

This bundle offers color variants, always includes a blender, and selects a cup in the chosen color. Parent product variant options use `value`; nested component variant options use `name` to match the order item's selected value.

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

The service resolves the second component to `CUP-RED`. Component prices `100.00` and `20.00` sum to the parent line price, `120.00`.

See [BundleItem](/schema-reference#bundleitem) for the complete component shape.

## Checkout behavior

Storefronts submit the bundle parent as the [order item](/schema-reference#orderitem). They must not calculate or submit component lines: the service resolves components from the current Product Bus entry, replacing any client-supplied nested `bundleItems`.

Resolved component prices must sum to the parent order item's `price.final`. Each component inherits the parent's quantity and currency.

Order previews and created orders retain resolved lines under the parent; they are not additional chargeable items. See [Estimates and cart totals](/estimates) for order and estimate response shapes.

## Rendering and structured data

Bundle composition is available in Product Bus JSON but is not expanded in automatic JSON-LD. The parent receives the same Product and Offer markup as other products, without `bundleItems` or component prices.

Use `jsonld` only when another structured-data consumer needs a different document. This override changes neither the Product Bus model nor checkout resolution. See [JSON-LD structured data](/rendering-guide#json-ld-structured-data) for generated output and override behavior.

## Next steps

- [Data ingestion](/data-ingestion): Load product records into the Product Bus
- [Rendering guide](/rendering-guide): Understand product-page and JSON-LD output
- [Estimates and cart totals](/estimates): Preview tax, shipping, and discounts before order creation
- [Schema reference](/schema-reference#productbusentry): Review the complete Product Bus and order field definitions