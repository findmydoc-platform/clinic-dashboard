# ADR 0004: Provider scope and controlled test state

- Status: Proposed
- Date: 2026-12-22
- Partially supersedes [ADR 0003](0003-domain-data-provider-composition.md) on provider coverage, inquiry mutations, source selection and test state.

## Context

The [composition root](../../src/features/clinic-dashboard/server.ts) now serves people who can work at multiple clinics or have no active assignment. The initial inquiry-only provider and reload assumptions no longer describe these flows.

## Decision

Keep the static [provider composition](../../src/features/clinic-dashboard/data-provider-composition.ts) on the server. Verify each requested clinic and capability against current Website authorization. Keep personal notifications available without choosing a clinic. A person with no authorized clinics cannot read clinic records.

Use a revisioned `changeState` command for inquiry transitions. Website checks the transition during the write. Keep domain errors in the [BFF contract](../authentication-and-bff.md#error-and-ui-state-mapping).

Controlled providers can retain synthetic mutations within a server process. A reload can observe them. Reset test state explicitly or restart the process. The [isolated acceptance lane](../testing/inquiry-communication-adoption.md) uses controlled authentication with local Website providers for inquiries, reviews and notifications.

## Consequences

Tests must isolate state between scenarios. A provider outage cannot switch live data to fixtures. Controlled mode remains unavailable in deployed environments and production builds.
