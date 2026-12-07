---
editorial:
  audience: "Developers and site administrators routing storefront URLs to product, commerce, and content backends"
  type: "how-to"
  goal: "Define URL patterns and backends in the site's public configuration, apply them with the configuration API, and confirm requests reach the intended backend"
  prerequisites: "An org and site, an admin token for the configuration API, the current public configuration to preserve, and the origin and path prefix of each backend"
  success: "A request to the aem.network URL for a matching path reaches the intended backend, and unmatched paths still reach Edge Delivery"
title: "AEM Network"
description: "Configure AEM Network routing for Edge Delivery Commerce sites."
tags: "pattern based routing, zero deployment config, multi region, cdn integration, glob pattern matching, resource inlining, microservices routing"
daPath: "/network"
status: migrated
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.52.2"
    lastReviewedCommit: "6eb5029"
    lastContentCommit: "6eb5029"
  helix-mixer:
    version: "v1.6.1"
    lastReviewedCommit: "b8acff4"
    lastContentCommit: "b8acff4"
  helix-product-pipeline:
    version: "v2.4.0"
    lastReviewedCommit: "5f3de79"
    lastContentCommit: "5f3de79"
  helix-product-indexer:
    version: "v2.0.1"
    lastReviewedCommit: "7f3fc84"
    lastContentCommit: "7f3fc84"
  helix-product-indexer-pump:
    version: "v2.0.1"
    lastReviewedCommit: "b745180"
    lastContentCommit: "b745180"
  helix-product-shared:
    version: "v1.5.3"
    lastReviewedCommit: "6ea43b0"
    lastContentCommit: "6ea43b0"
  helix-product-image-collector:
    version: "v2.0.1"
    lastReviewedCommit: "853fc30"
    lastContentCommit: "853fc30"
migration:
  from: "helix-commerce-documentation/documentation/network.md"
  migratedAt: "2026-06-15"
  notes: "Migrated as-is from the legacy documentation repo; source commits retain the original frontmatter baseline."
---

# AEM Network

## Overview

AEM Network routes requests for Edge Delivery Services and other backends through a single entry point. Routing is controlled by configuration, so you can update URL patterns and backend destinations without a separate deployment.

The configuration has two parts:

1. Patterns describe which incoming paths to match.
2. Backends define the destinations for matching requests.

## Pattern-based routing

AEM Network matches each request path against the configured patterns. When multiple patterns match, the longest matching pattern takes precedence.

Patterns use glob syntax:

- `*` matches characters within one path segment.
- `**` matches characters across multiple path segments.
- `default` names the fallback backend when no path pattern matches.

In JSON, each path pattern maps to a backend name. Multiple patterns can use the same backend. If no path pattern matches, AEM Network uses the backend named by `default`. If that backend is not defined—or no `default` is configured—the request falls back to the corresponding `aem.live` site.

### Example configuration

```json
{
  "public": {
    "mixerConfig": {
      "patterns": {
        "/cart/checkout/**": "commerce-backend",
        "/blog/**": "wordpress-backend",
        "/products/**": "pipeline-backend",
        "default": "edge-delivery"
      },
      "backends": {
        "commerce-backend": {
          "origin": "commerce.example.com",
          "protocol": "https"
        },
        "wordpress-backend": {
          "origin": "legacy-blog.example.com",
          "pathPrefix": "/blog"
        },
        "pipeline-backend": {
          "origin": "pipeline-cloudflare.adobecommerce.live",
          "pathPrefix": "/acme/commerce-site/main/"
        },
        "edge-delivery": {
          "origin": "main--mysite--acme.aem.live"
        }
      },
      "inlineNav": true,
      "inlineFooter": true
    }
  }
}
```

## Backend configuration

Define each backend with these properties:

- `origin` (required): Hostname or full URL of the backend.
- `protocol` (optional): `http` or `https`; defaults to `https`. An explicit `protocol` takes precedence over the protocol in a full `origin` URL; the URL's protocol is used only when `protocol` is not configured.
- `pathPrefix` (optional): Path prepended to the incoming request path.
- `path` (optional): Fixed path used instead of the incoming request path. When both `path` and `pathPrefix` are set, `path` takes precedence.

## How AEM Network works

AEM Network routes requests at the edge. For every `*.aem.live` domain, a corresponding `*.aem.network` domain is available. Without routing configuration, requests are forwarded to the corresponding `*.aem.live` domain.

## Experimental features

Resource inlining is experimental. Set `inlineNav` or `inlineFooter` to `true` to enable the corresponding option:

```json
{
  "inlineNav": true,
  "inlineFooter": true
}
```

Inlining may improve performance under some conditions. Contact Adobe before enabling it so performance can be compared before and after. The feature is experimental, and support may be removed.

### Zero-deployment configuration

Update the `public` configuration in your AEM Live site configuration to change routing. Changes apply on the next request, typically within 60 seconds. You can make changes programmatically and roll them back by restoring an earlier working configuration.

#### Update network configuration via API

Before you begin, have an admin token and a copy of the current configuration. The configuration API replaces the full configuration: include existing settings in the request so they are not overwritten. The example below is a minimal configuration; adapt it to preserve your site's settings.

Send a `POST` request to `https://admin.hlx.page/config/{org}/{site}/public.json` using the [configuration API](https://main--helix-website--adobe.aem.live/docs/admin.html#tag/siteConfig/operation/updateConfigSite). Include a valid [admin token](https://main--helix-website--adobe.aem.live/docs/admin.html#tag/authentication) in the `authorization` header.

```bash
curl -X POST "https://admin.hlx.page/config/{org}/{site}/public.json" \
  -H "authorization: token {your-admin-token}" \
  -H "Content-Type: application/json" \
  -d '{
    "mixerConfig": {
      "patterns": {
        "/products/**": "pipeline-backend",
        "/api/catalog/**": "commerce-backend",
        "default": "main-backend"
      },
      "backends": {
        "pipeline-backend": {
          "origin": "main--mysite--acme.aem.live"
        },
        "commerce-backend": {
          "origin": "api.adobecommerce.live",
          "protocol": "https"
        },
        "main-backend": {
          "origin": "main--mysite--acme.aem.live"
        }
      },
      "inlineNav": true,
      "inlineFooter": true
    }
  }'
```

A successful update returns status code `200` and the full configuration object in the response body. Then request an `aem.network` URL with a path covered by your pattern and confirm it reaches the intended backend. If a path reaches the wrong destination, check that the pattern maps to the intended backend name, that the backend exists, and that a more specific pattern is not taking precedence. For other status codes and response details, see the [API documentation](https://main--helix-website--adobe.aem.live/docs/admin.html#tag/siteConfig/operation/updateConfigSite).

## Common use cases

Common routing scenarios include e-commerce integration, microservices, and multi-region content.

### 1. E-commerce integration

Route product pages and checkout to commerce backends while keeping marketing content on AEM:

```text
/products/**     → Product Pipeline Backend
/checkout/**     → Commerce Backend
/cart/**         → Commerce Backend
/blog/**         → AEM Live
default          → AEM Live
```

Commerce backend support is still in development.

### 2. Microservices architecture

Route different paths to different services under one domain:

```text
/api/products/**   → Product Pipeline
/api/users/**      → User Service
/api/orders/**     → Order Service
default            → Edge Delivery Site
```

### 3. Multi-region content

Route paths organized by region to different backends:

```text
/us/**             → US Content Origin
/eu/**             → EU Content Origin
/asia/**           → Asia Content Origin
```

## URL structure

AEM Network URLs use this pattern:

```text
https://{ref}--{site}--{org}.aem.network/{path}
```

- `{ref}`: Branch or environment, such as `main`, `preview`, or `staging`.
- `{site}`: Site identifier.
- `{org}`: Organization identifier.
- `{path}`: Request path to route.

```text
https://main--mystore--acme.aem.network/products/mens-shoes
        └──┘  └─────┘  └──┘
         ref    site   org
```

## Using AEM Network with your CDN

AEM Network [supports the same Content Delivery Network (CDN) options as Edge Delivery Services](https://main--helix-website--adobe.aem.live/docs/byo-cdn-setup). Push invalidation is handled transparently.

When [setting up your CDN](https://main--helix-website--adobe.aem.live/docs/byo-cdn-setup#vendor-specific-setup-instructions), replace `aem.live` with `aem.network` in your backend or origin configuration.

## Production readiness note

AEM Network is used in production for sites with millions of page views. Validate custom configurations that were not applied by the AEM engineering team thoroughly before production use. Because configuration changes can affect live traffic, test them in a staging environment before deployment.

For assistance with custom routing configurations, consult the Adobe team.

## Next steps

- [Getting Started](/getting-started#step-1-configure-url-patterns-and-routing): Configure network routing with Product Pipeline.
- [Rendering Guide](/rendering-guide#url-pattern-configuration): Learn how network and pipeline work together to render products.
- [Security best practices](/security): Review API key management and data validation.