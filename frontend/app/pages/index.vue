<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { RefreshCw } from 'lucide-vue-next'
import { useDailyFocusStore } from '~/stores/useDailyFocusStore'
import { useReviewStore } from '~/stores/useReviewStore'
import { useKnowledgeGraphStore } from '~/stores/useKnowledgeGraphStore'
import { useNotesStore } from '~/stores/useNotesStore'
import HomeBentoDashboard from '~/components/dashboard/HomeBentoDashboard.vue'

const focusStore = useDailyFocusStore()
const reviewStore = useReviewStore()
const graphStore = useKnowledgeGraphStore()
const notesStore = useNotesStore()
const { locale } = useI18n()
const hasPrefetchedTelemetry = ref(false)

function prefetchDashboardTelemetry() {
  hasPrefetchedTelemetry.value = true
  if (!reviewStore.deckStatistics?.totalCards && typeof reviewStore.fetchDeckCards === 'function') {
    void reviewStore.fetchDeckCards({ pageSize: 1, countOnly: true }).catch(() => {})
  }
  if (!graphStore.rawData && typeof graphStore.fetchGraph === 'function') {
    void graphStore.fetchGraph().catch(() => {})
  }
  if (!notesStore.totalAllCount && !notesStore.highlights.length && typeof notesStore.fetchHighlights === 'function') {
    void notesStore.fetchHighlights({ pageSize: 1 }).catch(() => {})
  }
}

async function revalidateFocus() {
  try {
    await focusStore.fetchTodayFocus({ locale: locale.value })
  } catch {
    // Defensive background revalidation swallow
  }
}

async function retryLoad() {
  prefetchDashboardTelemetry()
  await revalidateFocus()
}

onMounted(async () => {
  prefetchDashboardTelemetry()
  if (!focusStore.data) {
    await revalidateFocus()
  } else {
    // Optimistic background revalidation when cached data is already present
    void revalidateFocus()
  }
})

// Listen to browser forward/back buttons (popstate) and Back-Forward Cache (pageshow)
if (typeof window !== 'undefined') {
  useEventListener(window, 'popstate', () => {
    void revalidateFocus()
  })

  useEventListener(window, 'pageshow', (event: PageTransitionEvent) => {
    if (event.persisted || focusStore.data) {
      void revalidateFocus()
    }
  })
}
</script>

<template>
  <div class="h-full flex flex-col overflow-hidden bg-slate-50 dark:bg-canvas transition-colors duration-200">
    <!-- Loading State -->
    <div
      v-if="!focusStore.data && (focusStore.isLoading || !focusStore.error)"
      class="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center my-auto"
    >
      <div
        class="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800/60 flex items-center justify-center shadow-sm mb-4"
      >
        <div class="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
      <p class="text-sm sm:text-base font-semibold text-slate-700 dark:text-slate-300">
        {{ $t('dashboard.loading_dashboard') }}
      </p>
    </div>

    <!-- Error Fallback State -->
    <div
      v-else-if="!focusStore.data && focusStore.error"
      class="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center my-auto"
    >
      <div class="max-w-md w-full glass-card p-6 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] space-y-4">
        <p class="text-sm sm:text-base font-medium text-slate-700 dark:text-slate-200">
          {{ focusStore.error }}
        </p>
        <button
          type="button"
          class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-500 px-5 text-sm sm:text-base font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          @click="retryLoad"
        >
          <RefreshCw class="w-4 h-4" aria-hidden="true" />
          <span>{{ $t('today.retry') }}</span>
        </button>
      </div>
    </div>

    <!-- Main Bento Dashboard -->
    <div v-else class="flex-1 overflow-y-auto lg:overflow-hidden">
      <HomeBentoDashboard :prefetched="hasPrefetchedTelemetry" />
    </div>
  </div>
</template>
