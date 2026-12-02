import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useApiClient } from '~/composables/useApiClient'
import { useAuthStore } from '~/stores/useAuthStore'

export interface UserProfile {
  id: string
  email: string
  name: string
  avatarUrl?: string
  preferredLocale: string
  targetRole: string
  dailyGoalMinutes: number
  preferredStudyTime?: string
  streakAlertTime?: string
  timeZone?: string
  isPushEnabled?: boolean
  hasPassword: boolean
  isGoogleLinked: boolean
}

export interface UserLearningStats {
  currentStreak: number
  longestStreak: number
  freezeCreditsRemaining: number
  totalDrillsCompleted: number
  averageScore: number
  totalCardsInDeck: number
  totalHighlightsSaved: number
  memberSince: string
}

export const useProfileStore = defineStore('profile', () => {
  const profile = ref<UserProfile | null>(null)
  const stats = ref<UserLearningStats | null>(null)
  const isLoading = ref(false)
  const isUpdating = ref(false)
  const error = ref<string | null>(null)
  const successMessage = ref<string | null>(null)

  async function fetchProfile() {
    isLoading.value = true
    error.value = null
    try {
      const api = useApiClient()
      const res = await api.get<{ user: UserProfile; stats: UserLearningStats }>('/api/v1/user/profile')
      profile.value = res.user
      stats.value = res.stats
      return res
    } catch (err: unknown) {
      error.value = err instanceof Error ? err.message : 'Failed to load profile.'
    } finally {
      isLoading.value = false
    }
  }

  async function updateProfile(data: {
    name?: string
    avatarUrl?: string
    preferredLocale?: string
    targetRole?: string
    dailyGoalMinutes?: number
    preferredStudyTime?: string
    streakAlertTime?: string
    timeZone?: string
    isPushEnabled?: boolean
  }) {
    isUpdating.value = true
    error.value = null
    successMessage.value = null
    try {
      const api = useApiClient()
      const updated = await api.put<{
        id: string
        email: string
        name: string
        avatarUrl?: string
        preferredLocale: string
        targetRole: string
        dailyGoalMinutes: number
        preferredStudyTime?: string
        streakAlertTime?: string
        timeZone?: string
        isPushEnabled?: boolean
      }>('/api/v1/user/profile', data)

      if (profile.value) {
        profile.value = {
          ...profile.value,
          ...updated
        }
      }
      // Sync with auth store & localStorage
      const authStore = useAuthStore()
      authStore.updateUser({
        name: updated.name,
        preferredLocale: updated.preferredLocale,
        targetRole: updated.targetRole,
        dailyGoalMinutes: updated.dailyGoalMinutes,
        avatarUrl: updated.avatarUrl
      })

      successMessage.value = 'Profile updated successfully.'
      return updated
    } catch (err: unknown) {
      error.value = err instanceof Error ? err.message : 'Failed to update profile.'
      throw err
    } finally {
      isUpdating.value = false
    }
  }

  async function changePassword(currentPassword: string | null | undefined, newPassword: string) {
    isUpdating.value = true
    error.value = null
    successMessage.value = null
    try {
      const api = useApiClient()
      const res = await api.put<{ message: string }>('/api/v1/user/change-password', {
        currentPassword: currentPassword || null,
        newPassword
      })

      if (profile.value) {
        profile.value.hasPassword = true
      }

      successMessage.value = res.message || 'Password changed successfully.'
      return res
    } catch (err: unknown) {
      error.value = err instanceof Error ? err.message : 'Failed to change password.'
      throw err
    } finally {
      isUpdating.value = false
    }
  }

  function reset() {
    profile.value = null
    stats.value = null
    isLoading.value = false
    isUpdating.value = false
    error.value = null
    successMessage.value = null
  }

  return {
    profile,
    stats,
    isLoading,
    isUpdating,
    error,
    successMessage,
    fetchProfile,
    updateProfile,
    changePassword,
    reset
  }
})
