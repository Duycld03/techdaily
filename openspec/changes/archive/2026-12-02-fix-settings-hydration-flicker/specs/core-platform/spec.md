## ADDED Requirements

### Requirement: Settings Initial Hydration Skeleton
On an uncached visit, the Settings interface SHALL render a loading skeleton inside the active tab panel while profile data and client notification status initialize in parallel, and SHALL reveal populated controls in a single render without displaying hardcoded default values or allowing premature submission.

#### Scenario: First uncached visit to Settings General tab
- **WHEN** an authenticated user with a saved mastery track of `Mid-Level Engineer` opens `/settings` before their profile has been fetched in the current session
- **THEN** the General tab renders a loading skeleton rather than flashing `Deep Work & Focus Practitioner` or an empty full-name input
- **AND** once profile data resolves, the identity badge, mastery track selector, daily goal, timezone, and full-name input appear populated with the user's persisted values in a single render.

#### Scenario: Uncached visit to Settings Notifications or Security tab
- **WHEN** an authenticated user opens `/settings?tab=notifications` or `/settings?tab=security` before profile and notification status initialization has completed
- **THEN** the active tab displays a loading skeleton until initialization finishes
- **AND** browser push support detection does not flash an unsupported-browser warning during SSR hydration
- **AND** the Security tab does not hide and then abruptly insert the current-password field after mount.

### Requirement: Settings Cache-First In-Session Revisit
When the active user's profile is already cached in the current authenticated session, Settings forms SHALL initialize immediately from cached profile data without a loading flash while revalidating silently in the background.

#### Scenario: Subsequent visit to Settings within the same session
- **WHEN** an authenticated user whose profile is already cached in the current session navigates back to `/settings`
- **THEN** the form controls render immediately with the cached user values and zero visual jump
- **AND** fresh profile data is revalidated in the background.

### Requirement: Session Profile Synchronization & Account Switch Isolation
Persisted profile updates to display identity, mastery track, and daily goal SHALL remain synchronized with the active client session profile, and signing out or switching accounts SHALL clear any cached user profile so previous account data cannot appear in subsequent views. When an account has no stored mastery track value, Settings SHALL consistently default to `Deep Work & Focus Practitioner`.

#### Scenario: Profile update synchronizes session identity and learning defaults
- **WHEN** an authenticated user updates their name, mastery track, or daily goal in Settings and saves successfully
- **THEN** the active client session profile reflects the updated name, mastery track, and daily goal immediately across views without requiring a full reload.

#### Scenario: Account logout or switch clears cached profile state
- **WHEN** a user logs out and another user signs in within the same browser session
- **THEN** cached profile data from the previous user is cleared before the new user views Settings
- **AND** Settings does not display the prior account's name, mastery track, or schedule preferences.

## MODIFIED Requirements

### Requirement: Brave Browser Push Service Restriction Handling & Actionable Guidance
The client-side Web Push composable (`useWebPush`) and Settings view (`settings.vue`) SHALL detect when push subscription fails due to browser-level push service restrictions (such as Brave browser disabling Google services for push messaging by default), classify the restriction, and present clear, localized, actionable instructions directing the user to `brave://settings/privacy`. The Settings Notifications tab SHALL NOT proactively inject the Brave restriction banner during initial page load before the user attempts to enable Web Push, preventing unprompted warnings and vertical layout shifts. Both the guidance heading and body SHALL be localized through i18n translation keys in English and Vietnamese.

#### Scenario: Push subscription on Brave browser with Google push services disabled
- **WHEN** a user on Brave browser attempts to enable Web Push notifications while "Use Google services for push messaging" is disabled in the browser settings
- **THEN** `useWebPush` catches the resulting `DOMException` (`"Registration failed - push service error"`), identifies the environment or error pattern, and classifies it as a Brave push service restriction
- **AND** the settings view displays an actionable localized alert/toast explaining that Brave requires enabling Google push services at `brave://settings/privacy` to receive notifications, suppressing confusing raw browser error strings.

#### Scenario: Opening Notifications tab on Brave without attempting push subscription
- **WHEN** an authenticated user on Brave browser navigates to `/settings?tab=notifications` without clicking the Web Push toggle
- **THEN** the Brave restriction banner is not injected on mount
- **AND** the Notifications tab renders without vertical layout shift.

#### Scenario: Localization parity for Brave push service instructions
- **WHEN** the Brave push service blocker is encountered under English (`en`) or Vietnamese (`vi`) locale
- **THEN** both the guidance title and instructional body are presented in the user's active locale using defined i18n translation keys without untranslated raw strings.

### Requirement: Deep-Linked Tab Synchronization & Profile Route Redirection
The Settings interface SHALL support deep-linking and state preservation via URL search parameters, and existing `/profile` routes SHALL seamlessly redirect to the unified settings view.
1. **URL Query Synchronization**:
   - The active tab SHALL resolve synchronously from `route.query.tab` (e.g. `/settings?tab=security`, `/settings?tab=notifications`, `/settings?tab=profile`) during initial setup so SSR and first client render display the requested tab directly without flashing `general`.
   - Clicking a rail tab updates the URL query without triggering full page reloads.
2. **Profile Route Redirection**:
   - Navigating to `/profile` SHALL immediately redirect to `/settings?tab=profile`, preserving backward compatibility for bookmarks and cached links.
3. **Application Shell Integration**:
   - The topbar user avatar chip (`AppHeader.vue`) SHALL link directly to `/settings?tab=profile`.
   - The sidebar navigation menu (`useNavigationMenu.ts`) under `nav.group_account` SHALL consolidate the separate Profile link into a unified "Settings & Profile" destination.

#### Scenario: Navigating from Legacy Profile Link
- **WHEN** a user navigates to `/profile` or clicks their user avatar in `AppHeader.vue`
- **THEN** the browser lands on `/settings?tab=profile` with the Profile & Identity tab actively selected.

#### Scenario: Deep-linking directly to Notifications or Security tab
- **WHEN** an authenticated user opens or refreshes `/settings?tab=notifications` or `/settings?tab=security`
- **THEN** the requested tab is selected from the initial render without flashing the General tab first.
