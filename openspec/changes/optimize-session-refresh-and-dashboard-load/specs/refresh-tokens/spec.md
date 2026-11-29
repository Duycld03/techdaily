# Spec Delta: refresh-tokens

## ADDED Requirements

### Requirement: Single-commit refresh token rotation persistence
When rotating an active, unused refresh token, the system SHALL persist the newly issued successor token and mark the predecessor token (`UsedAt` and `ReplacedByTokenId`) within a single atomic database transaction/commit, rather than issuing separate sequential write commits.

#### Scenario: Successful rotation completes in a single database commit
- **WHEN** an authenticated client submits a valid, unused, unexpired `refreshToken` cookie to `POST /api/v1/auth/refresh`
- **THEN** the successor token insertion and predecessor `UsedAt`/`ReplacedByTokenId` update are committed atomically together
- **AND** if a concurrent caller already rotated or revoked the predecessor token before commit, the operation handles the conflict without leaving an orphaned successor token.

#### Scenario: Multi-tab grace window remains intact after single-commit rotation
- **WHEN** a second concurrent request presents the predecessor `refreshToken` within 60 seconds after the single-commit rotation completes
- **THEN** the system returns a valid access token for the successor without revoking the token family.
