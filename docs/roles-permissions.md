---
editorial:
  audience: "Developers and site administrators granting access"
  type: "reference"
  goal: "Look up which roles can hold each permission, what each permission authorizes, and how scoped email permissions work"
  success: "The reader can decide which permissions a task needs, check whether a user, admin, legacy service, or JWT service token can hold them, and write a valid scoped email permission"
title: "Roles and permissions"
description: "Role-based permissions for users, admins, and service tokens."
tags: "email scopes, jwt, permission use cases, order listing"
daPath: "/authentication/roles-permissions"
status: new
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "v2.91.4"
    lastReviewedCommit: "4ebe8e1"
    lastContentCommit: "4ebe8e1"
---

# Roles and permissions

The Edge Commerce API uses role-based permissions. Each authenticated request is evaluated against the permission required by the route. If the token does not carry the required permission, the API returns an insufficient-scope error.

A permission has the form `{domain}:{action}`, for example `catalog:read` or `orders:write`. Some domains include a third segment, such as `journal:orders:read`.

## Roles

| Role | Who it represents | How permissions are assigned |
|------|-------------------|------------------------------|
| `user` | Authenticated customer | Automatically added to any valid user session with an email address |
| `admin` | Site administrator | Granted when the email is registered as an admin for the site |
| `service` | Legacy site-token caller | Granted when a legacy site token matches the site's configured token |
| Service token | Automation token | Not a role. A JWT service token carries an explicit permission list |

Unknown roles are ignored. A user session with an email always receives the `user` role even when no admin record exists.

## Role permissions

| Permission | User | Admin | Legacy service | JWT service token eligible |
|------------|------|-------|----------------|----------------------------|
| `catalog:read` | No | Yes | Yes | Yes |
| `catalog:write` | No | Yes | Yes | Yes |
| `orders:list` | No | Yes | No | Yes |
| `orders:read` | Yes | Yes | Yes | Yes |
| `orders:write` | Yes | Yes | Yes | Yes |
| `orders:custom:write` | No | Yes | Yes | Yes |
| `index:read` | No | Yes | Yes | Yes |
| `index:write` | No | Yes | Yes | Yes |
| `customers:read` | No | Yes | No | Yes |
| `customers:write` | No | Yes | No | Yes |
| `admins:read` | No | Yes | No | No |
| `admins:write` | No | Yes | No | No |
| `service_token:read` | No | Yes | Yes | No |
| `service_token:write` | No | Yes | No | No |
| `service_token:create` | No | Yes | No | No |
| `config:read` | No | Yes | No | No |
| `config:write` | No | Yes | No | No |
| `emails:send` | No | Yes | No | Yes |
| `secrets:write` | No | Yes | No | No |
| `journal:orders:read` | No | Yes | No | Yes |
| `journal:general:read` | No | Yes | No | Yes |
| `coupons:read` | No | Yes | No | Yes |
| `coupons:write` | No | Yes | No | Yes |
| `price_rules:read` | No | Yes | No | Yes |
| `price_rules:write` | No | Yes | No | Yes |

The `JWT service token eligible` column means the permission may be delegated when creating a JWT service token. The token still receives only the permissions explicitly listed at creation time.

`orders:list` authorizes listing a site's orders and is separate from customer-scoped order access. The `orders:read` and `orders:write` permissions support access to orders in the caller's customer scope; they do not grant site-wide order listing.

Administrator-management operations require both the applicable `admins:read` or `admins:write` permission and verification that the caller remains a current admin for the target site.

`PATCH /orders/{orderId}/custom` requires `orders:custom:write`. Holding `orders:write` without that dedicated permission does not authorize custom metadata updates.

## Permissions by use case

The groups below help you find individual permissions for a task. They do not grant access or create a separate API scope; the API evaluates the individual permission strings.

| Group | Permissions | Typical use |
|-------|-------------|-------------|
| Catalog | `catalog:read`, `catalog:write` | Product ingestion and product data retrieval |
| Orders | `orders:list`, `orders:read`, `orders:write`, `orders:custom:write` | Site-wide order listing, order lookup, order creation, and custom metadata updates |
| Indexes | `index:read`, `index:write` | Product index configuration and updates |
| Customers | `customers:read`, `customers:write` | [Customer profile and address management](/customers) |
| Config | `config:read`, `config:write` | [Site configuration](/configuration/site) management |
| Checkout secrets | `secrets:write` | Writing encrypted provider credentials |
| Service tokens | `service_token:read`, `service_token:write`, `service_token:create` | Managing service and legacy site tokens |
| Admins | `admins:read`, `admins:write` | Site-admin record management. Not available to service tokens |
| Email | `emails:send` plus destination scopes for JWT service tokens | Sending transactional emails; scopes must cover every recipient |
| Journal | `journal:orders:read`, `journal:general:read` | Reading [journal entries](/orders/journal) |
| Promotions | `coupons:read`, `coupons:write`, `price_rules:read`, `price_rules:write` | Managing coupons and price rules |

## Email scopes

Service tokens can include scoped email permissions such as:

```text
emails:send:alerts@example.com
emails:send:*@example.com
```

JWT service tokens must include both the base `emails:send` permission and destination scopes covering every recipient, including CC and BCC addresses. Admin sessions bypass email destination scoping.

## Next steps

- [Authentication overview](/authentication/overview): How tokens and site scoping work
- [Service tokens](/authentication/service-tokens): Create scoped tokens for automation
- [Site configuration](/configuration/site): Understand config permissions
- [Checkout secrets](/checkout/secrets): Understand why secrets require admin access