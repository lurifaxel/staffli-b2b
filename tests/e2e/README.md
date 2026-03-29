# Playwright Testing Guide

This folder contains the Playwright end-to-end suite for the repo.

## Default approach

Use mock mode by default.

The current Playwright setup starts the app in production mode with:
- `BYPASS_AUTH=true`
- `MOCK_MODE=true`
- `NEXT_PUBLIC_MOCK_MODE=true`

That keeps the suite fast, deterministic, and isolated from Supabase, IMAP, Tavily, Gemini, and other live services.

## Commands

Install the browser bundle:

```bash
npm run test:e2e:install
```

Run the suite:

```bash
npm run test:e2e
```

Run headed:

```bash
npm run test:e2e:headed
```

## Hard Safety Rule

Tests must never modify or delete database data that the test did not create itself.

This rule is mandatory:
- Never update shared rows.
- Never delete shared rows.
- Never assume old dev or staging data is safe to reuse.
- Never write cleanup code that removes records by broad filters unless those filters only match test-owned data created in that run.

If a test needs database access:
- Create the minimum required data during the test or in that test's setup.
- Mark it clearly as test-owned with unique identifiers.
- Clean up only the records created by that test.
- Prefer leaving test-owned data behind over risking deletion or mutation of non-test data.

## Writing new tests

Prefer tests that:
- exercise user-visible behavior
- use stable selectors based on labels, roles, and text
- avoid coupling to volatile implementation details
- stay independent from other tests

If a future test truly requires a real database:
- document why mock mode is not sufficient
- use isolated test-only records
- scope any cleanup to those exact records
- do not run the test against production data
