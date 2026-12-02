import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import SettingsPage from '~/pages/settings.vue'
import AppSelect from '~/components/common/AppSelect.vue'
import { useProfileStore } from '~/stores/useProfileStore'
import { useToast } from '~/composables/useToast'
import { ApiError } from '~/composables/useApiClient'
import { ref } from 'vue'

const mockSendTestPush = vi.fn()
const mockSubscribeUser = vi.fn()
const mockUnsubscribeUser = vi.fn()
const mockCheckSubscriptionStatus = vi.fn()
const mockIsSubscribed = ref(true)
const mockIsPushSupported = ref(true)
const mockApiGet = vi.fn(async (_url: string) => ({
  user: {
    id: 'usr-1',
    email: 'test@deeppace.test',
    name: 'Test User',
    preferredLocale: 'en',
    targetRole: 'Deep Work & Focus Practitioner',
    dailyGoalMinutes: 10,
    preferredStudyTime: '08:00',
    streakAlertTime: '20:00',
    timeZone: 'UTC',
    hasPassword: true,
    isGoogleLinked: false
  }
}))

vi.mock('~/composables/useApiClient', () => ({
  ApiError: class ApiError extends Error {
    code?: string
    status: number
    details?: unknown
    data?: unknown
    constructor(message: string, status: number, code?: string, details?: unknown, data?: unknown) {
      super(message)
      this.name = 'ApiError'
      this.status = status
      this.code = code
      this.details = details
      this.data = data
    }
  },
  useApiClient: () => ({
    get: mockApiGet,
    post: vi.fn(),
    put: vi.fn()
  })
}))

vi.mock('~/composables/useWebPush', () => ({
  useWebPush: () => ({
    isPushSupported: mockIsPushSupported,
    isSubscribed: mockIsSubscribed,
    isLoading: ref(false),
    checkSubscriptionStatus: mockCheckSubscriptionStatus,
    subscribeUser: mockSubscribeUser,
    unsubscribeUser: mockUnsubscribeUser,
    sendTestPush: mockSendTestPush
  })
}))

describe('SettingsPage handleSendTestPush', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const toast = useToast()
    toast.clear()
    vi.clearAllMocks()
    mockIsSubscribed.value = true
  })

  it('shows success toast when test push succeeds with sent > 0', async () => {
    mockSendTestPush.mockResolvedValueOnce({ success: true, sent: 1, total: 1, stalePurged: 0 })

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true
        }
      }
    })
    const notifTab = wrapper.findAll('button').find(b => b.text().includes('settings.tab_notifications'))
    expect(notifTab).toBeDefined()
    await notifTab?.trigger('click')
    await flushPromises()

    const testBtn = wrapper.findAll('button').find(b => b.text().includes('settings.web_push_test_btn'))
    expect(testBtn).toBeDefined()
    await testBtn!.trigger('click')
    await flushPromises()

    const toast = useToast()
    const lastToast = toast.toasts.value[toast.toasts.value.length - 1]
    expect(lastToast).toBeDefined()
    expect(lastToast?.type).toBe('success')
    expect(lastToast?.message).toBe('settings.web_push_test_success')
  })

  it('shows warning toast when test push succeeds with sent === 0', async () => {
    mockSendTestPush.mockResolvedValueOnce({ success: true, sent: 0, total: 1, stalePurged: 0 })

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true
        }
      }
    })
    const notifTab = wrapper.findAll('button').find(b => b.text().includes('settings.tab_notifications'))
    expect(notifTab).toBeDefined()
    await notifTab?.trigger('click')
    await flushPromises()

    const testBtn = wrapper.findAll('button').find(b => b.text().includes('settings.web_push_test_btn'))
    await testBtn!.trigger('click')
    await flushPromises()

    const toast = useToast()
    const lastToast = toast.toasts.value[toast.toasts.value.length - 1]
    expect(lastToast).toBeDefined()
    expect(lastToast?.type).toBe('warning')
    expect(lastToast?.message).toBe('settings.web_push_test_zero_sent')
  })

  it('handles PUSH_SUBSCRIPTION_EXPIRED ApiError by setting isSubscribed false and 8000ms error toast', async () => {
    const error = new ApiError(
      'Push notification subscription has expired.',
      400,
      'PUSH_SUBSCRIPTION_EXPIRED',
      null,
      { code: 'PUSH_SUBSCRIPTION_EXPIRED' }
    )
    mockSendTestPush.mockRejectedValueOnce(error)

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true
        }
      }
    })
    const notifTab = wrapper.findAll('button').find(b => b.text().includes('settings.tab_notifications'))
    expect(notifTab).toBeDefined()
    await notifTab?.trigger('click')
    await flushPromises()

    const testBtn = wrapper.findAll('button').find(b => b.text().includes('settings.web_push_test_btn'))
    await testBtn!.trigger('click')
    await flushPromises()

    expect(mockIsSubscribed.value).toBe(false)
    const toast = useToast()
    const lastToast = toast.toasts.value[toast.toasts.value.length - 1]
    expect(lastToast).toBeDefined()
    expect(lastToast?.type).toBe('error')
    expect(lastToast?.message).toBe('settings.web_push_test_expired')
    expect(lastToast?.duration).toBe(8000)
  })

  it('handles other errors using formatError and fallback key', async () => {
    const error = new ApiError(
      'Failed to deliver test notification.',
      400,
      'PUSH_DELIVERY_FAILED',
      null,
      { code: 'PUSH_DELIVERY_FAILED' }
    )
    mockSendTestPush.mockRejectedValueOnce(error)

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true
        }
      }
    })
    const notifTab = wrapper.findAll('button').find(b => b.text().includes('settings.tab_notifications'))
    expect(notifTab).toBeDefined()
    await notifTab?.trigger('click')
    await flushPromises()

    const testBtn = wrapper.findAll('button').find(b => b.text().includes('settings.web_push_test_btn'))
    await testBtn!.trigger('click')
    await flushPromises()

    const toast = useToast()
    const lastToast = toast.toasts.value[toast.toasts.value.length - 1]
    expect(lastToast).toBeDefined()
    expect(lastToast?.type).toBe('error')
    expect(lastToast?.message).toBe('api_errors.PUSH_DELIVERY_FAILED')
  })
})

describe('SettingsPage Timezone Auto-Persist', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    const toast = useToast()
    toast.toasts.value = []
  })

  it('automatically persists timezone to profileStore on selection change', async () => {
    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppSelect: true
        }
      }
    })
    await flushPromises()

    const profileStore = useProfileStore()
    const updateSpy = vi.spyOn(profileStore, 'updateProfile').mockResolvedValueOnce({
      id: 'user-1',
      email: 'test@example.com',
      name: 'Test User',
      preferredLocale: 'en',
      targetRole: 'Fullstack',
      dailyGoalMinutes: 30,
      timeZone: 'Asia/Tokyo'
    })
    // Timezone selector is directly available on the General tab
    await flushPromises()

    const appSelects = wrapper.findAllComponents(AppSelect)
    const tzSelect = appSelects.find(c => {
      const opts = c.props('options') as Array<{ value: string }> | undefined
      return opts?.some(o => o.value === 'UTC' || o.value === 'Asia/Ho_Chi_Minh')
    }) ?? appSelects[2]
    expect(tzSelect).toBeDefined()

    await tzSelect!.vm.$emit('update:modelValue', 'Asia/Tokyo')
    await flushPromises()

    expect(updateSpy).toHaveBeenCalledWith({ timeZone: 'Asia/Tokyo' })
    const toast = useToast()
    const lastToast = toast.toasts.value[toast.toasts.value.length - 1]
    expect(lastToast).toBeDefined()
    expect(lastToast?.type).toBe('success')
  })
})

describe('SettingsPage Unified Navigation & Account Tabs', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    const toast = useToast()
    toast.toasts.value = []
  })

  it('renders consolidated navigation rail tabs', async () => {
    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppSelect: true,
          AppTimePicker: true,
        }
      }
    })
    await flushPromises()

    const buttons = wrapper.findAll('button')
    expect(buttons.some(b => b.text().includes('settings.tab_general'))).toBe(true)
    expect(buttons.some(b => b.text().includes('settings.tab_notifications'))).toBe(true)
    expect(buttons.some(b => b.text().includes('settings.tab_security'))).toBe(true)
  })

  it('submits profile updates on profile tab', async () => {
    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppSelect: true,
          AppTimePicker: true,
        }
      }
    })
    await flushPromises()

    const profileStore = useProfileStore()
    const updateSpy = vi.spyOn(profileStore, 'updateProfile').mockResolvedValueOnce({
      id: 'usr-1',
      email: 'test@deeppace.test',
      name: 'Alex Principal',
      targetRole: 'Principal Architect',
      dailyGoalMinutes: 15,
      preferredLocale: 'en'
    })

    // Profile tab is active by default
    const nameInput = wrapper.find('input[type="text"]')
    expect(nameInput.exists()).toBe(true)
    await nameInput.setValue('Alex Principal')

    const form = wrapper.find('form')
    await form.trigger('submit.prevent')
    await flushPromises()

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Alex Principal'
      })
    )
    const toast = useToast()
    const lastToast = toast.toasts.value[toast.toasts.value.length - 1]
    expect(lastToast?.type).toBe('success')
  })

  it('provides mastery track options including Deep Work and legacy tracks, and submits targetRole', async () => {
    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true,
        }
      }
    })
    await flushPromises()

    const selectComponents = wrapper.findAllComponents(AppSelect)
    const trackSelect = selectComponents.find(c => {
      const opts = c.props('options') as Array<{ value: string; label: string }> | undefined
      return opts?.some(o => o.value === 'Deep Work & Focus Practitioner')
    })
    expect(trackSelect).toBeDefined()
    const options = trackSelect?.props('options') as Array<{ value: string; label: string }>
    expect(options.some(o => o.value === 'Deep Work & Focus Practitioner')).toBe(true)
    expect(options.some(o => o.value === 'System Architect & Decision Maker')).toBe(true)
    expect(options.some(o => o.value === 'Senior Engineer')).toBe(true)

    const profileStore = useProfileStore()
    const updateSpy = vi.spyOn(profileStore, 'updateProfile').mockResolvedValueOnce({
      id: 'usr-1',
      email: 'test@deeppace.dev',
      name: 'Deep Practitioner',
      targetRole: 'Deep Work & Focus Practitioner',
      dailyGoalMinutes: 15,
      preferredLocale: 'en'
    })

    const nameInput = wrapper.find('input[type="text"]')
    await nameInput.setValue('Deep Practitioner')

    await trackSelect?.vm.$emit('update:modelValue', 'Deep Work & Focus Practitioner')

    const form = wrapper.find('form')
    await form.trigger('submit.prevent')
    await flushPromises()

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Deep Practitioner',
        targetRole: 'Deep Work & Focus Practitioner'
      })
    )
  })

  it('submits password change on security tab', async () => {
    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppSelect: true,
          AppTimePicker: true,
        }
      }
    })
    await flushPromises()

    const profileStore = useProfileStore()
    if (profileStore.profile) {
      profileStore.profile.hasPassword = true
    }

    const secTab = wrapper.findAll('button').find(b => b.text().includes('settings.tab_security'))
    await secTab?.trigger('click')
    await flushPromises()

    const changePwdSpy = vi.spyOn(profileStore, 'changePassword').mockResolvedValueOnce({ message: 'Password changed successfully.' })

    const pwdInputs = wrapper.findAll('input[type="password"]')
    expect(pwdInputs.length).toBeGreaterThanOrEqual(2)

    // Enter current, new, and confirm passwords
    await pwdInputs[0]?.setValue('OldSecret123!')
    await pwdInputs[1]?.setValue('NewSecret123!')
    if (pwdInputs[2]) {
      await pwdInputs[2].setValue('NewSecret123!')
    }

    const form = wrapper.find('form')
    await form.trigger('submit.prevent')
    await flushPromises()

    expect(changePwdSpy).toHaveBeenCalled()
  })

  it('uses canonical deeppace_auto_advance_cards storage key and preserves preference', async () => {
    localStorage.setItem('deeppace_auto_advance_cards', 'false')
    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          StudioLayout: { template: '<div><slot name="header" /><slot name="main" /></div>' },
          AppTimePicker: { template: '<div>AppTimePicker</div>' },
          AppSelect: { template: '<div>AppSelect</div>' }
        },
        mocks: {
          $t: (key: string) => key
        }
      }
    })
    await flushPromises()
    expect(localStorage.getItem('techdaily-auto-advance-cards')).toBeNull()
  })
})

describe('SettingsPage Zero-Flash Hydration & On-Demand Brave Guidance', () => {
  const originalUseRoute = (globalThis as Record<string, unknown>).useRoute

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    const toast = useToast()
    toast.clear()
    mockIsSubscribed.value = false
    mockIsPushSupported.value = true
    ;(globalThis as Record<string, unknown>).useRoute = originalUseRoute
  })

  it('renders skeleton before profile loads, blocks premature form rendering, and populates persisted values in one render without calling quiz stats', async () => {
    let resolveProfile!: (val: unknown) => void
    mockApiGet.mockImplementationOnce(
      () => new Promise((resolve) => { resolveProfile = resolve })
    )

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true
        }
      }
    })

    // Before fetch resolves: skeleton is shown, form & hardcoded role badge are absent
    expect(wrapper.find('[data-testid="settings-general-skeleton"]').exists()).toBe(true)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('[data-testid="settings-role-badge"]').exists()).toBe(false)

    // Verify no unused quiz stats call was fired
    expect(mockApiGet).toHaveBeenCalledTimes(1)
    expect(mockApiGet).toHaveBeenCalledWith('/api/v1/user/profile')

    resolveProfile({
      user: {
        id: 'u-42',
        email: 'duy@deeppace.test',
        name: 'Duy nguyễn',
        preferredLocale: 'vi',
        targetRole: 'Mid-Level Engineer',
        dailyGoalMinutes: 15,
        preferredStudyTime: '07:30',
        streakAlertTime: '21:00',
        timeZone: 'Asia/Ho_Chi_Minh',
        hasPassword: true,
        isGoogleLinked: false
      }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-general-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('form').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-role-badge"]').text()).toBe('Mid-Level Engineer')
    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('Duy nguyễn')
  })

  it('hydrates immediately from cached profileStore on revisit and preserves in-progress edits during background revalidation', async () => {
    const profileStore = useProfileStore()
    profileStore.profile = {
      id: 'u-42',
      email: 'duy@deeppace.test',
      name: 'Duy nguyễn',
      preferredLocale: 'vi',
      targetRole: 'Mid-Level Engineer',
      dailyGoalMinutes: 15,
      preferredStudyTime: '07:30',
      streakAlertTime: '21:00',
      timeZone: 'Asia/Ho_Chi_Minh',
      hasPassword: true,
      isGoogleLinked: false
    }

    let resolveBgFetch!: (val: unknown) => void
    mockApiGet.mockImplementationOnce(
      () => new Promise((resolve) => { resolveBgFetch = resolve })
    )

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true
        }
      }
    })

    // Immediate form render with cached values, no skeleton
    expect(wrapper.find('[data-testid="settings-general-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="settings-role-badge"]').text()).toBe('Mid-Level Engineer')
    const nameInput = wrapper.find('input[type="text"]')
    expect((nameInput.element as HTMLInputElement).value).toBe('Duy nguyễn')

    // User starts typing before background revalidation resolves
    await nameInput.setValue('Duy Edited')

    resolveBgFetch({
      user: {
        ...profileStore.profile,
        name: 'Duy Server Old'
      }
    })
    await flushPromises()

    // In-progress edit must not be clobbered
    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('Duy Edited')
  })

  it('updates pristine cached form fields when background revalidation returns newer server data', async () => {
    const profileStore = useProfileStore()
    profileStore.profile = {
      id: 'u-42',
      email: 'duy@deeppace.test',
      name: 'Duy Cached',
      preferredLocale: 'vi',
      targetRole: 'Mid-Level Engineer',
      dailyGoalMinutes: 10,
      preferredStudyTime: '08:00',
      streakAlertTime: '20:00',
      timeZone: 'Asia/Ho_Chi_Minh',
      hasPassword: true,
      isGoogleLinked: false
    }

    let resolveBgFetch!: (val: unknown) => void
    mockApiGet.mockImplementationOnce(
      () => new Promise((resolve) => { resolveBgFetch = resolve })
    )

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true
        }
      }
    })

    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('Duy Cached')

    // User has not edited anything; background revalidation delivers fresher server data
    resolveBgFetch({
      user: {
        ...profileStore.profile,
        name: 'Duy Fresh From Server',
        targetRole: 'Staff Engineer'
      }
    })
    await flushPromises()

    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('Duy Fresh From Server')
    expect(wrapper.find('[data-testid="settings-role-badge"]').text()).toBe('Staff Engineer')
  })

  it('shows localized error fallback with retry when initial profile load fails', async () => {
    mockApiGet.mockRejectedValueOnce(new Error('Network down'))

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true
        }
      }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-load-error"]').exists()).toBe(true)
    expect(wrapper.find('form').exists()).toBe(false)

    // Retry succeeds
    mockApiGet.mockResolvedValueOnce({
      user: {
        id: 'u-42',
        email: 'duy@deeppace.test',
        name: 'Recovered User',
        preferredLocale: 'en',
        targetRole: '',
        dailyGoalMinutes: 10,
        preferredStudyTime: '08:00',
        streakAlertTime: '20:00',
        timeZone: 'UTC',
        hasPassword: true,
        isGoogleLinked: false
      }
    })

    const retryBtn = wrapper.find('[data-testid="settings-load-error"] button')
    await retryBtn.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-load-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="settings-role-badge"]').text()).toBe('Deep Work & Focus Practitioner')
    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('Recovered User')
  })

  it('resolves deep-linked route.query.tab synchronously without flashing general tab', async () => {
    ;(globalThis as Record<string, unknown>).useRoute = () => ({
      path: '/settings',
      params: {},
      query: { tab: 'security' }
    })

    let resolveProfile!: (val: unknown) => void
    mockApiGet.mockImplementationOnce(
      () => new Promise((resolve) => { resolveProfile = resolve })
    )

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true
        }
      }
    })

    // Immediately on Security tab skeleton, never General tab
    expect(wrapper.find('[data-testid="settings-security-skeleton"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="settings-general-skeleton"]').exists()).toBe(false)

    resolveProfile({
      user: {
        id: 'u-1',
        email: 'sec@deeppace.test',
        name: 'Sec User',
        preferredLocale: 'en',
        targetRole: 'Mid-Level Engineer',
        dailyGoalMinutes: 10,
        hasPassword: true,
        isGoogleLinked: false
      }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-security-skeleton"]').exists()).toBe(false)
    expect(wrapper.findAll('input[type="password"]').length).toBe(3)
  })

  it('does not inject Brave banner proactively on mount and displays localized Brave guidance only when push subscription is blocked', async () => {
    ;(globalThis as Record<string, unknown>).useRoute = () => ({
      path: '/settings',
      params: {},
      query: { tab: 'notifications' }
    })

    Object.defineProperty(globalThis.navigator, 'brave', {
      value: { isBrave: vi.fn(async () => true) },
      configurable: true
    })

    try {
      const wrapper = mount(SettingsPage, {
        global: {
          stubs: {
            ThemeToggle: true,
            LocaleSelector: true,
            AppTimePicker: true
          }
        }
      })
      await flushPromises()

      // Even on Brave with isSubscribed=false, guide must NOT appear proactively on mount
      expect(wrapper.find('[data-testid="brave-push-guide"]').exists()).toBe(false)

      // Attempt to enable push -> blocked by Brave
      mockSubscribeUser.mockRejectedValueOnce(new Error('settings.brave_push_service_blocked'))
      const pushSwitch = wrapper.find('button[role="switch"]')
      expect(pushSwitch.exists()).toBe(true)
      await pushSwitch.trigger('click')
      await flushPromises()

      const guide = wrapper.find('[data-testid="brave-push-guide"]')
      expect(guide.exists()).toBe(true)
      expect(guide.text()).toContain('settings.brave_push_service_title')
      expect(guide.text()).toContain('settings.brave_push_service_blocked')

      // Subsequent successful subscription clears the guide
      mockSubscribeUser.mockResolvedValueOnce(true)
      const profileStore = useProfileStore()
      vi.spyOn(profileStore, 'updateProfile').mockResolvedValueOnce({
        id: 'usr-1',
        email: 'test@deeppace.test',
        name: 'Test User',
        preferredLocale: 'en',
        targetRole: 'Deep Work & Focus Practitioner',
        dailyGoalMinutes: 10,
        isPushEnabled: true
      })
      await pushSwitch.trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-testid="brave-push-guide"]').exists()).toBe(false)
    } finally {
      Reflect.deleteProperty(globalThis.navigator, 'brave')
    }
  })

  it('gates Notifications tab on push status readiness so unsupported warning does not flash before check completes', async () => {
    ;(globalThis as Record<string, unknown>).useRoute = () => ({
      path: '/settings',
      params: {},
      query: { tab: 'notifications' }
    })

    mockIsPushSupported.value = false
    let resolveCheck!: () => void
    mockCheckSubscriptionStatus.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => { resolveCheck = () => resolve(false) })
    )

    const wrapper = mount(SettingsPage, {
      global: {
        stubs: {
          ThemeToggle: true,
          LocaleSelector: true,
          AppTimePicker: true
        }
      }
    })

    // While checkSubscriptionStatus is pending, skeleton shows and unsupported text is NOT rendered
    expect(wrapper.find('[data-testid="settings-notifications-skeleton"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('settings.web_push_not_supported')

    mockIsPushSupported.value = true
    resolveCheck()
    await flushPromises()

    expect(wrapper.find('[data-testid="settings-notifications-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('button[role="switch"]').exists()).toBe(true)
  })
})
