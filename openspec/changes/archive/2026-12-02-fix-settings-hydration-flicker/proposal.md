# Proposal

## Why

Opening `/settings` currently flashes hardcoded default values (`Deep Work & Focus Practitioner`, empty full name, default daily goal/schedule, hidden password field) before abruptly jumping to the user's real profile once async requests finish, and the Notifications tab suffers an additional layout shift when the Brave push warning banner is injected at the end of a sequential `onMounted` waterfall. Eliminating these hydration flickers and aligning the Brave warning with the existing specification prevents visual jarring, removes an unused blocking API call, and prevents accidental overwrites of user settings before profile data loads.

## What Changes

- **Zero-flash Settings hydration across all three tabs (`general`, `notifications`, `security`)**:
  - Resolve `route.query.tab` synchronously during setup instead of inside `onMounted` so deep links and page refreshes never flash the `general` tab first.
  - Initialize Settings state cache-first from `profileStore.profile` when an up-to-date profile for the active user is already loaded in memory, revalidating silently in the background.
  - Render a layout-matched loading skeleton inside the active tab panel during first-time uncached hydration so hardcoded defaults (`Deep Work & Focus Practitioner`, empty name input, default times, missing `hasPassword` field) are never shown and forms cannot be prematurely submitted.
  - Remove the unused `quizStore.fetchStats()` call from `settings.vue` and run profile hydration and Web Push subscription checks in parallel instead of sequentially.
  - Make Web Push browser-support detection SSR-safe so the "not supported" warning does not flash during hydration.
- **Spec-aligned Brave push guidance**:
  - Stop proactively probing `navigator.brave.isBrave()` on mount to inject the Brave warning banner above the Web Push controls; display the Brave guidance banner strictly when a push subscription attempt fails due to Brave/browser push service restrictions (matching the `core-platform` specification).
  - Localize the Brave guidance banner title in both `en` and `vi` locales (replacing the hardcoded English heading).
- **Session & profile store synchronization**:
  - Extend `AuthUser` / `SessionProfile` with optional `targetRole` and `dailyGoalMinutes` and synchronize them into `authStore.updateUser()` after `profileStore.updateProfile()` succeeds.
  - Standardize the fallback mastery track in `settings.vue` to `'Deep Work & Focus Practitioner'` (removing the stale `'Senior Engineer'` fallback).
  - Reset `profileStore` state on session logout/clear and account switch so stale profile data from a previous account cannot leak across SPA sessions.

## Capabilities

### New Capabilities
<!-- None; all behavioral changes belong to existing core-platform Settings, Profile, and Web Push requirements. -->

### Modified Capabilities
- `core-platform`: Add zero-flash Settings hydration and store synchronization requirements, refine deep-linked tab resolution to avoid initial tab flashes, and clarify on-demand (non-proactive) localized Brave push guidance behavior.

## Impact

- **Frontend pages & components**: `frontend/app/pages/settings.vue`, `frontend/app/composables/useWebPush.ts`
- **Frontend stores & types**: `frontend/app/stores/useProfileStore.ts`, `frontend/app/stores/useAuthStore.ts`, `frontend/app/utils/clientStorage.ts`
- **Localization**: `frontend/app/i18n/locales/en.json`, `frontend/app/i18n/locales/vi.json`
- **Tests**: `frontend/tests/pages/settings.spec.ts`, `frontend/tests/stores/profile.spec.ts`, `frontend/tests/stores/auth.spec.ts`, `frontend/tests/composables/useWebPush.spec.ts`
- **Backend / APIs**: No backend or database schema changes required; `POST /api/v1/auth/login` and `PUT /api/v1/user/profile` already return `targetRole` and `dailyGoalMinutes`.
