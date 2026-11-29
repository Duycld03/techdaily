import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useDailyFocusStore } from '~/stores/useDailyFocusStore'

const explanationRequests = vi.hoisted(() => [] as unknown[])
const todayFocusRequests = vi.hoisted(() => [] as string[])
const mockFocusData = {
  question: {
    id: 'q-1',
    questionText: 'When does destructuring reactive() lose reactivity?',
    options: [
      'Wrap with reactive()',
      'Use shallowRef() avoiding deep Proxy traversal',
      'Individual ref() properties',
      'Disable reactivity'
    ],
    expectedKeyPoints: ['Proxy getter', 'Loss of track()'],
    modelAnswerMarkdown: 'Destructuring breaks Proxy reference...',
    difficulty: 1
  },
  documentChunk: {
    id: 'c-1',
    chunkOrder: 1,
    chapterTitle: 'Reactivity Engine',
    originalTextMarkdown: 'Vue 3 Reactivity uses ES6 Proxy...',
    summaryMarkdown: 'Summary of Reactivity...',
    keyTakeaways: ['Proxy tracks get/set'],
    language: 'en',
    estimatedReadMinutes: 3
  },
  drill: {
    id: 'd-1',
    scheduledDate: '2026-08-31',
    status: 0,
    attemptCount: 0
  },
  currentStreak: 5,
  longestStreak: 12,
  freezeCreditsRemaining: 2
}

vi.mock('~/composables/useApiClient', () => ({
  useApiClient: () => ({
    get: vi.fn(async (url: string) => {
      if (url.includes('/today')) {
        todayFocusRequests.push(url)
        return JSON.parse(JSON.stringify(mockFocusData))
      }
      throw new Error('Not found')
    }),
    post: vi.fn(async (url: string, body: any) => {
      if (url.includes('/explain-term')) {
        explanationRequests.push(body)
        return { term: body.term, explanation: 'Real explanation', locale: body.locale }
      }
      if (url.includes('/submit')) {
        if (url.includes('invalid-drill-id')) {
          throw new Error('HTTP Error 401')
        }
        if (body.selectedOptionIndex !== undefined) {
          return {
            isCorrect: body.selectedOptionIndex === 1,
            selectedOptionIndex: body.selectedOptionIndex,
            correctOptionIndex: 1,
            score: body.selectedOptionIndex === 1 ? 10 : 0,
            explanationMarkdown: '### Architectural Breakdown\nshallowRef avoids deep proxy wrapping.',
            currentStreak: 6,
            longestStreak: 12,
            totalDrillsCompleted: 6,
            averageScore: 9.5
          }
        }
        return {
          review: {
            score: 9,
            summaryFeedback: 'Excellent architecture answer',
            strengths: ['Accurate Proxy mechanism breakdown'],
            missingPoints: [],
            improvedAnswerMarkdown: 'Principal level answer...'
          },
          currentStreak: 6,
          longestStreak: 12,
          totalDrillsCompleted: 6,
          averageScore: 9.0
        }
      }
      throw new Error('Not found')
    })
  })
}))

describe('useDailyFocusStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    todayFocusRequests.length = 0
  })

  it('sends free-text source contextLabel and locale to the explanation API without category aliases', async () => {
    explanationRequests.length = 0
    await useDailyFocusStore().explainTerm('Genome', 'Novel biological systems', 'Selected source text', 'vi')
    expect(explanationRequests).toEqual([{
      term: 'Genome', contextLabel: 'Novel biological systems', context: 'Selected source text', locale: 'vi'
    }])
  })

  it('fetches today focus curriculum and stores it in state', async () => {
    const focus = useDailyFocusStore()
    expect(focus.data).toBeNull()

    await focus.fetchTodayFocus()
    expect(focus.data).not.toBeNull()
    expect(focus.data?.documentChunk?.chapterTitle).toBe('Reactivity Engine')
    expect(focus.data?.question.options).toHaveLength(4)
    expect(focus.data?.currentStreak).toBe(5)
  })

  it('submits scenario option and updates state with score and explanation', async () => {
    const focus = useDailyFocusStore()
    await focus.fetchTodayFocus()

    const result = await focus.submitOption(1, 'en')

    expect(result?.isCorrect).toBe(true)
    expect(result?.score).toBe(10)
    expect(result?.correctOptionIndex).toBe(1)
    expect(focus.data?.drill.status).toBe(2)
    expect(focus.data?.drill.selectedOptionIndex).toBe(1)
    expect(focus.data?.drill.isCorrect).toBe(true)
    expect(focus.data?.question.correctOptionIndex).toBe(1)
    expect(focus.data?.question.explanationMarkdown).toContain('shallowRef avoids deep proxy wrapping')
    expect(focus.data?.currentStreak).toBe(6)
  })

  it('submits incorrect scenario option and records zero score with review scheduling', async () => {
    const focus = useDailyFocusStore()
    await focus.fetchTodayFocus()

    const result = await focus.submitOption(0, 'en')

    expect(result?.isCorrect).toBe(false)
    expect(result?.score).toBe(0)
    expect(focus.data?.drill.status).toBe(2)
    expect(focus.data?.drill.selectedOptionIndex).toBe(0)
    expect(focus.data?.drill.isCorrect).toBe(false)
  })

  it('preserves question data and does not pollute focusStore.error on submission failure', async () => {
    const focus = useDailyFocusStore()
    await focus.fetchTodayFocus()

    // Corrupt drill id to cause submission failure in mock
    focus.data!.drill.id = 'invalid-drill-id'

    await expect(focus.submitOption(1, 'en')).rejects.toThrow()

    // Critical assertion: focus.error must remain null so today.vue does not unmount
    expect(focus.error).toBeNull()
    expect(focus.data).not.toBeNull()
    expect(focus.data?.question.options).toHaveLength(4)
  })

  it('consumes chunk fields and does not expose topic', async () => {
    const focus = useDailyFocusStore()
    await focus.fetchTodayFocus()

    expect(focus.data?.documentChunk).toBeDefined()
    expect(focus.data?.documentChunk?.chapterTitle).toBe('Reactivity Engine')
    expect(focus.data?.documentChunk?.keyTakeaways).toEqual(['Proxy tracks get/set'])
    expect((focus.data as any)?.topic).toBeUndefined()
  })

  it('deduplicates concurrent identical fetchTodayFocus calls', async () => {
    const focus = useDailyFocusStore()
    const first = focus.fetchTodayFocus({ locale: 'vi' })
    const second = focus.fetchTodayFocus({ locale: 'vi' })

    const [res1, res2] = await Promise.all([first, second])
    expect(todayFocusRequests).toEqual(['/api/v1/daily/today?locale=vi'])
    expect(res1?.documentChunk?.id).toBe('c-1')
    expect(res2?.documentChunk?.id).toBe('c-1')
  })
})
