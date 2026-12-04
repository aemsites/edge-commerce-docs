---
title: "Commerce Alerts and Observability"
description: "Configure commerce alert delivery and investigate price-consistency and verified reCAPTCHA bot observations."
daPath: "/commerce-alerts"
tags: "webhooks, reCAPTCHA, log queries, sampling"
status: draft
managed: true
sourceFormat: markdown
sources:
  helix-commerce-api:
    version: "unknown"
    lastReviewedCommit: "6eb5029"
    lastContentCommit: "6eb5029"
---

# Commerce Alerts and Observability

Commerce alerts report selected price-consistency and verified reCAPTCHA bot observations. You can optionally deliver alert messages to a Slack channel and use structured bot logs to investigate bot prevalence.

Alerts are observational. They do not change checkout behavior, allowlist bots, or override reCAPTCHA decisions.

## Configure Slack delivery

Set the optional `ALERTS_SLACK_WEBHOOK_URL` environment variable to the incoming webhook URL for your commerce alerts channel.

```text
ALERTS_SLACK_WEBHOOK_URL={your-slack-webhook-url}
```

If the variable is not configured:

- Alerts continue to be written to commerce logs.
- No Slack message is sent.
- Request and reCAPTCHA decisions are unchanged.

Slack delivery is best effort. Messages can be dropped when the destination rate-limits requests or when delivery fails. Use structured logs for investigation and counting rather than Slack message totals.

Slack messages include environment and organization/site labels. The Slack header can be truncated, but the fallback text contains the complete alert title.

## Price consistency alerts

Price consistency alerts use the following alert names:

- `PRICE_CONSISTENCY_PREVIEW`
- `PRICE_CONSISTENCY_CREATE`

The alerts are emitted only when the inconsistent price does not reject the request.

When a price consistency check is enforced:

- The existing `400` response is unchanged.
- No price consistency alert log is emitted for that failure.
- No Slack message is sent for that failure.

When a check is relaxed, the system reports each inconsistent item. Bundle price-sum checks can be relaxed independently of item-price checks, so relaxed bundle inconsistencies are also reported.

Other alerts, including `BUNDLE_CHANGED_CREATE` and verified reCAPTCHA bot alerts, are not suppressed by price consistency enforcement.

## Verified reCAPTCHA bot alerts

A completed reCAPTCHA assessment can identify verified bots. When it does, the system emits one alert log and attempts to send one Slack message to the configured commerce alerts channel.

The alert is named `RECAPTCHA_VERIFIED_BOT`. Its detail includes the bot identities and outcome, for example:

```text
Verified Bot Passed Recaptcha (AI_AGENT/google-agent, SEARCH_INDEXER/duck-duck-bot)
```

A failed assessment uses `Failed` instead of `Passed`:

```text
Verified Bot Failed Recaptcha (AI_AGENT/google-agent, SEARCH_INDEXER/duck-duck-bot)
```

Bot identities are comma-delimited and sorted so that response ordering does not change alert grouping. Missing values use these placeholders:

- Bot type: `BOT_TYPE_UNSPECIFIED`
- Bot name: `unknown`

Malformed bot entries are ignored.

A `Passed` outcome means that the existing token, action, score, and hostname checks passed. It does not mean that an order completed or that the bot was allowed to bypass a security decision.

The alert context includes:

- The complete `riskAnalysis`
- The reCAPTCHA action
- The outcome, either `passed` or `failed`
- The rejection reason when applicable

Tokens and request signals are not included in the alert.

Both passes and failures can generate alerts. Alerts are not throttled or sampled by the commerce alerting behavior, so one shopping session can produce multiple assessments, especially when a shopper requests multiple order previews.

Assessments without verified bots do not produce verified bot alerts or bot logs. Bypassed requests and fail-open assessment errors are not counted as passes or failures.

## Use structured bot logs

For prevalence analysis, use the structured bot observation logs rather than the alert logs or Slack messages. The system writes one structured `recaptcha verified bot` object log for each verified bot in an assessment.

Each bot observation includes:

- `botType`
- `name`
- `outcome`
- `action`
- Rejection `reason` when applicable
- The complete `riskAnalysis`

The indexed fields are available as bare fields, such as `botType`, `name`, and `outcome`. The alert log serializes its context into a message string, so fields nested under `context` are not directly indexed there.

## Query bot observations

In Workers Observability, filter log events whose `$metadata.message` includes `recaptcha verified bot`. Then group the matching rows by the bare indexed fields:

```text
botType
name
outcome
```

You can also group or filter by:

```text
action
reason
```

A query workflow can be represented as:

```text
Filter: $metadata.message contains "recaptcha verified bot"
Group by: botType, name, outcome
Optional fields: action, reason
```

The resulting counts represent bot appearances in reCAPTCHA assessments. They do not represent unique agents, sessions, shoppers, or purchases.

Do not count these sources for prevalence analysis:

- Worker invocation totals
- Slack messages
- `RECAPTCHA_VERIFIED_BOT` alert messages

Slack delivery is best effort, and alert messages contain serialized payloads rather than directly indexed bot fields.

## Account for sampling and retention

Bot observation counts are subject to the log sampling and retention behavior of the observability service. Counts may therefore differ from the number of assessments processed by the commerce API.

When investigating trends:

- Compare equivalent time ranges.
- Treat counts as assessment observations, not unique bots.
- Use structured bot logs instead of Slack delivery totals.
- Account for sampled or expired log data before comparing periods.

## Understand decision boundaries

Verified bot alerts provide visibility into reCAPTCHA outcomes. They do not:

- Allowlist a bot type or bot name
- Change token validation
- Change action, score, or hostname checks
- Convert a failed assessment into a passed assessment
- Change order completion behavior
- Suppress or approve a purchase

Use the existing reCAPTCHA result and request response to determine whether a request was accepted or rejected. Use alerts and structured logs to investigate the observed bot activity.