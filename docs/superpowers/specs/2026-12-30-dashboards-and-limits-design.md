# Dashboards and monthly limits

Status: approved in chat on 2026-12-30. Builds on `2026-12-30-accounts-and-organizations-design.md`.

## What and why
The super admin runs the product and needs to see who uses it and hold the cost. An organization's admin needs to see their
team, its reports and what is left this month. Before this, both had only a list of people.

## Limits (`lib/accounts/usage.ts`)
- One `Usage` row per company researched by AI: Sentiment, Research, Portfolio check or Ready to Buy each count as one.
- Taken **before** a run starts, all or nothing, under one database lock, so two runs at once cannot both take the last one.
- Given back when the company failed or its saved research was used again. Resuming a run does not count twice (`ref`).
- A month is a calendar month in India. Starting limits: organization 20, individual 2, the whole product 300.
- The super admin changes all three, and one organization's own limit. The super admin's own runs count only toward the total.
- Questions to documents are not counted. Command-line runs are not counted.

## Control room, `/admin` (super admin)
Its own layout: side menu, no site header, flat and dense. Overview, Organizations (and one page each), People, Requests, Limits.
It shows how much each customer uses, never a report, a company name or a document.
Pausing a person signs them out everywhere and stops them signing in; their data is kept.

## Team workspace, `/team` (organization admin)
The product's look, with tabs: Overview, People, Reports, Activity. An admin may delete any of the organization's reports.
Operators see their own and the team's usage on `/account`.

## Approaches
1. **Pages rendered on the server, reading our own database (chosen).** Every number is checked against the viewer in one file.
2. A ready admin template or outside analytics: more to install, a look that is not ours, and customers' usage sent elsewhere.

## Not now
Money instead of companies (a run's cost is not saved), email, operators deleting reports, charts over more than one month.
