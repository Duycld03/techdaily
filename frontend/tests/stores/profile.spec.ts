import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useProfileStore } from '~/stores/useProfileStore'
import { useAuthStore } from '~/stores/useAuthStore'

const mockProfile = {
  user: {
    id: 'u-1',
    email: 'architect@deeppace.test',
    name: 'Senior Architect',
    avatarUrl: undefined,
    preferredLocale: 'en',
    targetRole: 'Principal Architect',
    dailyGoalMinutes: 15,
    hasPassword: true,
    isGoogleLinked: false
  },
  stats: {
    currentStreak: 10,
    longestStreak: 25,
    freezeCreditsRemaining: 2,
    totalDrillsCompleted: 10,
    averageScore: 9.2,
    totalCardsInDeck: 18,
    totalHighlightsSaved: 7,
    memberSince: '2026-08-01T00:00:00Z'
  }
}

vi.mock('~/composables/useApiClient', () => ({
  useApiClient: () => ({
    get: vi.fn(async (url: string) => {
      if (url.includes('/profile')) return mockProfile
      throw new Error('Not found')
    }),
    put: vi.fn(async (url: string, body: any) => {
      if (url.includes('/change-password')) {
        return { message: 'Password updated successfully.' }
      }
      if (url.includes('/profile')) {
        return {
          id: 'u-1',
          email: 'architect@deeppace.test',
          name: body.name || 'Updated Name',
          targetRole: body.targetRole || 'Principal Architect',
          dailyGoalMinutes: body.dailyGoalMinutes || 15,
          preferredLocale: body.preferredLocale || 'vi',
        }
      }
      throw new Error('Not found')
    })
  })
}))

describe('useProfileStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('fetches user profile and learning statistics', async () => {
    const store = useProfileStore()
    expect(store.profile).toBeNull()
    expect(store.stats).toBeNull()

    await store.fetchProfile()
    expect(store.profile?.name).toBe('Senior Architect')
    expect(store.profile?.targetRole).toBe('Principal Architect')
    expect(store.stats?.currentStreak).toBe(10)
    expect(store.stats?.averageScore).toBe(9.2)
  })

  it('updates profile metadata', async () => {
    const store = useProfileStore()
    await store.fetchProfile()

    await store.updateProfile({
      name: 'Tech Lead Manager',
      targetRole: 'Tech Lead',
      dailyGoalMinutes: 30
    })

    expect(store.profile?.name).toBe('Tech Lead Manager')
    expect(store.profile?.targetRole).toBe('Tech Lead')
    expect(store.profile?.dailyGoalMinutes).toBe(30)
    expect(store.successMessage).toBe('Profile updated successfully.')
  })

  it('changes password successfully', async () => {
    const store = useProfileStore()
    await store.fetchProfile()

    const res = await store.changePassword('oldpassword', 'newSecurePass123')
    expect(res.message).toBe('Password updated successfully.')
    expect(store.profile?.hasPassword).toBe(true)
  })

  it('allows Google OAuth user to establish initial password without current password', async () => {
    const store = useProfileStore()
    await store.fetchProfile()
    if (store.profile) {
      store.profile.hasPassword = false
    }

    const res = await store.changePassword(null, 'BrandNewGooglePassword123!')
    expect(res.message).toBe('Password updated successfully.')
    expect(store.profile?.hasPassword).toBe(true)
  })

  it('synchronizes targetRole and dailyGoalMinutes back to authStore on updateProfile', async () => {
    const authStore = useAuthStore()
    authStore.user = {
      id: 'u-1',
      email: 'architect@deeppace.test',
      name: 'Senior Architect',
      preferredLocale: 'en',
      targetRole: 'Senior Engineer',
      dailyGoalMinutes: 10
    }

    const store = useProfileStore()
    await store.fetchProfile()
    await store.updateProfile({
      name: 'Staff Architect',
      targetRole: 'Mid-Level Engineer',
      dailyGoalMinutes: 30
    })

    expect(authStore.user?.name).toBe('Staff Architect')
    expect(authStore.user?.targetRole).toBe('Mid-Level Engineer')
    expect(authStore.user?.dailyGoalMinutes).toBe(30)
  })

  it('clears cached profile and stats on reset()', async () => {
    const store = useProfileStore()
    await store.fetchProfile()
    expect(store.profile).not.toBeNull()
    expect(store.stats).not.toBeNull()

    store.reset()
    expect(store.profile).toBeNull()
    expect(store.stats).toBeNull()
    expect(store.error).toBeNull()
    expect(store.successMessage).toBeNull()
  })
})
