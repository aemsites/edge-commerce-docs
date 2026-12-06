---
editorial:
  audience: "Developers and site administrators securing Edge Commerce integrations"
  type: "explanation"
  goal: "Choose the credential type, access scope, and data-validation practices an integration should apply and why"
  success: "The reader can pick a service token or admin session for a task, name the operations that need an admin session, and list the validation steps to apply before ingestion"
title: "Security best practices"
description: "API key management and data validation best practices."
tags: "allowed origins, access scoping, xss prevention"
status: migrated
managed: true
sourceFormat: markdown
---

# Security best practices

## Token management

Use [service tokens](/authentication/service-tokens) for automation and integrations. Create one token per integration, grant only the permissions it needs, and rotate tokens regularly. Never commit tokens to version control; store them in a secret management system.

Use an authenticated admin session for sensitive setup tasks such as writing provider credentials to the [secrets store](/checkout/secrets). Service tokens are intentionally blocked from some high-privilege operations, including secrets writes and token administration.

## Access control

Review [roles and permissions](/authentication/roles-permissions) before granting access. Permissions are scoped by organization and site, and routes check the specific permission required for the operation.

## Data validation

Validate all product data before ingestion to catch issues early. Sanitize HTML content to prevent Cross-Site Scripting (XSS) vulnerabilities, and validate external URLs for images to ensure they point to trusted sources.

## Next steps

- [Site configuration](/configuration/site): Configure allowed origins, auth and reCAPTCHA
- [Authentication overview](/authentication/overview): Learn how tokens and site scoping work
- [Roles and permissions](/authentication/roles-permissions): Review access levels and permissions by use case
- [Secrets store](/checkout/secrets): Store provider credentials securely
- [Data ingestion](/data-ingestion#etl-process-overview): Validate data during the ETL process
- [API reference](/api-reference): Complete endpoint details
