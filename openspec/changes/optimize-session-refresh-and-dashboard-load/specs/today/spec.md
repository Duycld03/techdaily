# Spec Delta: today

## ADDED Requirements

### Requirement: Deterministic Home Dashboard Initial Loading State
When the Home Dashboard (`/`) mounts with no cached daily focus payload and no error state (`!data && !error`), the page SHALL display the loading state until the initial focus request settles, without prematurely mounting and unmounting the Bento dashboard component.

#### Scenario: Cold initial visit to Home Dashboard
- **WHEN** an authenticated user visits `/` with `focusStore.data` unset and `focusStore.error` unset
- **THEN** the Home Dashboard displays the centered loading state while the initial focus request runs
- **AND** `HomeBentoDashboard` mounts only once after `focusStore.data` (or `focusStore.error`) resolves.

#### Scenario: Revisit to Home Dashboard with cached focus data
- **WHEN** an authenticated user visits `/` while `focusStore.data` is already populated
- **THEN** `HomeBentoDashboard` renders immediately without reverting to the full-page loading spinner during background revalidation.

### Requirement: Single-Flight Dashboard Telemetry Deduplication
Concurrent non-forced calls to fetch the knowledge graph or daily focus telemetry for the same parameters while an identical request is already in flight SHALL share the active request promise instead of issuing duplicate network requests.

#### Scenario: Concurrent non-forced knowledge graph fetches share one request
- **WHEN** two components or lifecycle hooks invoke `fetchGraph()` without `force = true` while the first request is still pending
- **THEN** only one `GET /api/v1/graph` HTTP request is sent
- **AND** both callers await the same resolution and receive consistent store state.

#### Scenario: Forced knowledge graph refresh bypasses cached data safely
- **WHEN** a caller invokes `fetchGraph(true)` after initial data has loaded
- **THEN** a fresh `GET /api/v1/graph` request is executed to refresh the graph state.
