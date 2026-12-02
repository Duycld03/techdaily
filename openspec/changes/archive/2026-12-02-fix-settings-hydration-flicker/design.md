# Design

## Context

See `proposal.md` for user-visible symptoms and scope, and `specs/core-platform/spec.md` for behavioral contracts.

Currently, `frontend/app/pages/settings.vue` initializes all local form refs (`name`, `targetRole`, `dailyGoalMinutes`, `preferredStudyTime`, `streakAlertTime`, `timeZone`, `activeTab`, `showBraveGuide`) to hardcoded defaults and immediately renders the interactive forms on SSR and initial client mount. Inside `onMounted`, it executes a sequential waterfall:
1. `Promise.all([profileStore.fetchProfile(), quizStore.fetchStats()])` — where `quizStore` is never referenced anywhere in `settings.vue`.
2. `await checkSubscriptionStatus()` — only started after the network calls finish.
3. `navigator.brave.isBrave().then(...)` — only started after push status finishes, mutating `showBraveGuide` to `true` and pushing the entire Notifications panel downward.

Meanwhile, `useProfileStore.updateProfile()` omits `targetRole` and `dailyGoalMinutes` when syncing back to `authStore.updateUser()`, and `useAuthStore.clearSession()` / account switches do not clear `useProfileStore`.

## Goals / Non-Goals

**Goals:**
- Guarantee zero visual jump from hardcoded defaults to persisted data across all three Settings tabs (`general`, `notifications`, `security`) on both cold entry and in-session revisits.
- Eliminate vertical layout shifts on the Notifications tab by removing proactive Brave probing on mount and executing profile fetch and push status checks in parallel.
- Resolve `route.query.tab` synchronously during setup so deep links and refreshes render the target tab immediately.
- Keep `authStore.user` synchronized with saved `targetRole` and `dailyGoalMinutes`, and isolate `profileStore` across account switches/logouts.

**Non-Goals:**
- Changing backend endpoints, DTOs, or database schema (`POST /api/v1/auth/login` and `PUT /api/v1/user/profile` already return `targetRole` and `dailyGoalMinutes`).
- Moving Settings data fetching to SSR (`useAsyncData`) — `settings.vue` relies on client-side JWT/storage resolution and browser ServiceWorker/PushManager APIs, so client-gated hydration with a short skeleton fits the existing SPA-authenticated page model cleanly.
- Altering the `MasterDetailLayout` shell, navigation rail structure, or form validation rules.

## Decisions

### 1. Cache-First Setup Hydration + Per-Tab Skeleton Gate
- **Decision**: Compute `cachedProfile` synchronously during `<script setup>` from `profileStore.profile` (only when `profileStore.profile` exists and, if `authStore.user?.id` is present, matches `authStore.user.id`). If present, immediately populate all form refs (`name`, `targetRole`, `dailyGoalMinutes`, `preferredStudyTime`, `streakAlertTime`, `timeZone`) and set `isProfileReady = true`. Otherwise, keep `isProfileReady = false` and render a layout-matched skeleton inside the active tab panel until `profileStore.fetchProfile()` settles.
- **Per-tab readiness**:
  - `general` and `security` wait on `isProfileReady`.
  - `notifications` waits on `isProfileReady && isPushStatusReady` so the push toggle, browser-support state, active endpoint banner, and schedule pickers appear together in one paint.
- **Error resilience**: If `fetchProfile()` fails on an uncached visit (`!profileStore.profile && profileStore.error`), exit the skeleton and render a localized error callout with a retry button rather than leaving an infinite skeleton or showing fake default form values.
- **Alternatives considered**:
  - *Prefill from `authStore.user` without skeleton*: Eliminates `name`/`targetRole`/`dailyGoalMinutes` flicker on `general`, but `timeZone`, `preferredStudyTime`, `streakAlertTime`, `isSubscribed`, `hasPassword`, and `isGoogleLinked` are absent from `authStore.user` and would still jump after mount; it also leaves the Submit button active before full hydration.
  - *Always show skeleton even on revisits*: Adds unnecessary flicker when navigating back to `/settings` within the same session.

### 2. Parallel Initialization & Removal of Unused `quizStore.fetchStats()`
- **Decision**: Remove the `useInterviewQuizStore` import and `quizStore.fetchStats()` call from `settings.vue`. Run `profileStore.fetchProfile()` and `checkSubscriptionStatus()` concurrently via `Promise.allSettled` inside `onMounted`, updating local form state only when the user has not already started editing (on initial hydration, or syncing cleanly after fetch).
- **Rationale**: `quizStore` has zero references in `settings.vue`'s template or script logic. Removing it cuts an unnecessary HTTP round-trip, and parallelizing `checkSubscriptionStatus()` removes the waterfall delay on the Notifications tab.

### 3. Synchronous Tab Resolution & SSR-Safe Push Capability Gating
- **Decision**: Extract a pure helper `resolveSettingsTab(tabQuery)` and initialize `activeTab = ref<SettingsTab>(resolveSettingsTab(route.query.tab))` directly in `<script setup>`, keeping the existing `watch(() => route.query.tab, ...)` for browser history navigation.
- **Decision**: Gate the Notifications tab content on `isPushStatusReady` (which starts `false` on SSR and flips `true` inside `onMounted` after `checkSubscriptionStatus()`). Because the push support branch (`v-if="!isPushSupported"`) only renders after client mount, SSR never emits the false-negative "not supported" warning.
- **Alternatives considered**: Wrapping the toggle in `<ClientOnly>` would still leave schedule fields and `isSubscribed` racing independently; gating the tab body on `isProfileReady && isPushStatusReady` solves both consistently.

### 4. On-Demand Localized Brave Push Guidance (Spec Alignment)
- **Decision**: Remove the proactive `navigator.brave.isBrave()` probe from `onMounted`. Keep `showBraveGuide` driven exclusively by `handleTogglePush()` when `subscribeUser()` fails with `settings.brave_push_service_blocked` or a push-service restriction error, and clear `showBraveGuide = false` when subscription succeeds. Replace the hardcoded `"Brave Browser Push Service Required"` heading with a new i18n key `settings.brave_push_service_title` in `en.json` and `vi.json`.
- **Rationale**: Matches `core-platform/spec.md` (*"WHEN a user on Brave browser attempts to enable Web Push notifications..."*), eliminates the unprompted layout shift on mount, and resolves the English-only heading bug.

### 5. Auth/Profile Store Synchronization & Session Cleanup
- **Decision**:
  - Add optional `targetRole?: string` and `dailyGoalMinutes?: number` to `SessionProfile` (`frontend/app/utils/clientStorage.ts`) and `AuthUser` (`frontend/app/stores/useAuthStore.ts`).
  - Pass `targetRole: updated.targetRole` and `dailyGoalMinutes: updated.dailyGoalMinutes` to `authStore.updateUser(...)` inside `useProfileStore.updateProfile()`.
  - Add a `reset()` action to `useProfileStore` that clears `profile`, `stats`, `error`, and `successMessage`, and call it inside `useAuthStore.clearSession()` and whenever `useAuthStore.setSession()` changes the active user ID (wrapped in `try { ... } catch {}` to remain safe in isolated unit tests without full Pinia wiring, matching `useCatalogStore().cleanup()`).
  - Unify the fallback `targetRole` in `settings.vue` to `'Deep Work & Focus Practitioner'`.

## Risks / Trade-offs

- **[Risk] Existing unit tests in `settings.spec.ts` assert immediate form interaction before `flushPromises()`** → Mitigation: Audit `settings.spec.ts` during implementation; tests already call `await flushPromises()` after mounting or tab click, and any test interacting before mount resolution will be updated to await hydration and explicitly verify skeleton-to-hydrated transitions.
- **[Risk] Background revalidation overwriting in-progress edits on revisit** → Mitigation: On a cache-hit revisit, track a simple `hasUserEdited` flag (or only overwrite form refs if unchanged from the cached baseline) so silent background revalidation never clobbers a user's keystrokes.
- **[Risk] `fetchProfile()` network failure trapping user in skeleton** → Mitigation: Transition `isProfileReady` (or render an explicit error + retry block when `!profileStore.profile && profileStore.error`) in `finally` so the UI always reaches a clear interactive state.
- **[Risk] Circular import between `useAuthStore` and `useProfileStore`** → Mitigation: `useAuthStore` already calls `useCatalogStore().cleanup()` dynamically inside `clearSession()` via Nuxt auto-imports / lazy invocation; follow the same pattern or import `useProfileStore` lazily inside the action to avoid top-level circular initialization issues.
