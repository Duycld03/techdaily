# Tasks

## 1. Frontend — Session & Profile Store Synchronization

- [x] 1.1 Extend `SessionProfile` (`frontend/app/utils/clientStorage.ts`) and `AuthUser` (`frontend/app/stores/useAuthStore.ts`) with optional `targetRole` and `dailyGoalMinutes`, sync them inside `useProfileStore.updateProfile()` (`frontend/app/stores/useProfileStore.ts`), add `reset()` to `useProfileStore`, and invoke it from `useAuthStore.clearSession()` and on user ID change in `setSession()`; verify with updated unit tests in `frontend/tests/stores/profile.spec.ts` and `frontend/tests/stores/auth.spec.ts` via `cd frontend && npm test -- tests/stores/profile.spec.ts tests/stores/auth.spec.ts`.

## 2. Frontend — Settings Page Zero-Flash Hydration & Localization

- [x] 2.1 Add localized Brave guidance title key `settings.brave_push_service_title` to `frontend/app/i18n/locales/en.json` and `frontend/app/i18n/locales/vi.json` and verify valid JSON parsing with `node -e "JSON.parse(require('fs').readFileSync('frontend/app/i18n/locales/en.json','utf8')); JSON.parse(require('fs').readFileSync('frontend/app/i18n/locales/vi.json','utf8'))"`.
- [x] 2.2 Refactor `frontend/app/pages/settings.vue` to resolve `route.query.tab` synchronously in setup, hydrate cache-first from matching `profileStore.profile` (without clobbering user edits during background revalidation), remove unused `quizStore.fetchStats()`, run `profileStore.fetchProfile()` and `checkSubscriptionStatus()` in parallel, standardize the missing-role fallback to `'Deep Work & Focus Practitioner'`, and render per-tab loading skeletons (with an error/retry fallback if initial fetch fails) until required initialization completes; verify behavioral contracts (skeleton before hydration, zero default-value submission before load, immediate cached revisit, synchronous deep-link tab selection, and no `quizStore` fetch) in `frontend/tests/pages/settings.spec.ts` via `cd frontend && npm test -- tests/pages/settings.spec.ts`.
- [x] 2.3 Remove proactive `navigator.brave.isBrave()` banner injection from `onMounted` in `frontend/app/pages/settings.vue`, render the localized Brave guidance banner (`settings.brave_push_service_title` + `settings.brave_push_service_blocked`) strictly when a user push subscription attempt fails with a Brave/push-service restriction (clearing it upon successful subscription), and ensure SSR-safe push support gating on the Notifications tab; verify with unit tests in `frontend/tests/pages/settings.spec.ts` and `frontend/tests/composables/useWebPush.spec.ts` via `cd frontend && npm test -- tests/pages/settings.spec.ts tests/composables/useWebPush.spec.ts`.

## 3. Frontend — Full Verification Gates

- [x] 3.1 Run the full frontend test suite and typecheck/lint checks (`cd frontend && npm test`) and confirm 100% pass with zero behavioral regressions.
- [x] 3.2 Run automated headless Chromium visual verification against `/settings`, `/settings?tab=notifications`, and `/settings?tab=security` on Desktop (`1440x900`) and Mobile (`390x844`) viewports in both `en` and `vi` locales to confirm zero hydration flash, zero Brave banner layout shift on mount, and clean skeleton-to-content rendering.
