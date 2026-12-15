import { deserializeGame, serializeGame } from '../sim/SaveSystem'
import type { GameState } from '../sim/types'
import { ACADEMY_CONTENT_VERSION, academyLessons, lessonById, type Lesson, type LessonContext } from './AcademyLessons'

export const ACADEMY_STORAGE_KEY = 'arcana-city.academy.v1'
export interface Attempt {
  lesson: string; version: number; step: number; checked: number[]; hint: number;
  status: 'active' | 'completed' | 'skipped';
  result?: string[];
  evidence?: Record<string, number>;
}
export interface AcademyProgress {
  format: 1; content: number; completed: Record<string, number>; skipped: Record<string, number>;
  active?: Attempt; snapshot?: string;
}
export const blankProgress = (): AcademyProgress => ({ format: 1, content: ACADEMY_CONTENT_VERSION, completed: {}, skipped: {} })
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function decodeProgress(raw: string | null): AcademyProgress {
  if (!raw) return blankProgress()
  try {
    const value: unknown = JSON.parse(raw)
    if (!record(value) || value.format !== 1) return blankProgress()
    const copyEntries = (source: unknown) => {
      if (!record(source)) return {}
      return Object.fromEntries(Object.entries(source).filter(([id, version]) => academyLessons.some(lesson => lesson.id === id) && integer(version))) as Record<string, number>
    }
    const progress: AcademyProgress = { ...blankProgress(), completed: copyEntries(value.completed), skipped: copyEntries(value.skipped) }
    if (integer(value.content)) progress.content = value.content
    const active = value.active
    if (!record(active) || typeof active.lesson !== 'string' || !integer(active.version) || !integer(active.step)) return progress
    const lesson = lessonById(active.lesson)
    if (!lesson || (active.status !== 'active' && active.status !== 'completed' && active.status !== 'skipped')) return progress
    if (active.step > lesson.steps.length || (active.status === 'active' && active.step >= lesson.steps.length)) return progress
    const current = active.version === lesson.version ? lesson.steps[active.step] : undefined
    const checked = current?.kind === 'action' && Array.isArray(active.checked)
      ? [...new Set(active.checked.filter(index => integer(index) && index < current.checks.length && current.checks[index].remember))] : []
    const previous = active.version === lesson.version && active.status !== 'skipped' ? lesson.steps[active.step - 1] : undefined
    const result = previous?.kind === 'action' && Array.isArray(active.result)
      && active.result.length === previous.checks.length && active.result.every(item => typeof item === 'string') ? active.result : undefined
    const evidence = active.version === lesson.version && record(active.evidence) ? Object.fromEntries(Object.entries(active.evidence).filter(
      ([, value]) => typeof value === 'number' && Number.isFinite(value))) as Record<string, number> : undefined
    progress.active = { lesson: lesson.id, version: active.version, step: active.step, checked, hint: integer(active.hint) ? active.hint : 0, status: active.status, result, evidence }
    if (typeof value.snapshot === 'string' && value.snapshot.length <= 4_000_000) progress.snapshot = value.snapshot
    return progress
  } catch { return blankProgress() }
}

export function readProgress(): AcademyProgress {
  try { return decodeProgress(localStorage.getItem(ACADEMY_STORAGE_KEY)) } catch { return blankProgress() }
}

export function writeProgress(progress: AcademyProgress, state: GameState): boolean {
  try {
    localStorage.setItem(ACADEMY_STORAGE_KEY, JSON.stringify({ ...progress, content: ACADEMY_CONTENT_VERSION, snapshot: serializeGame(state) }))
    return true
  } catch { return false }
}

export function resumeState(progress: AcademyProgress): GameState | null {
  const lesson = progress.active && lessonById(progress.active.lesson)
  if (!lesson || lesson.version !== progress.active?.version || !progress.snapshot) return null
  const state = deserializeGame(progress.snapshot)
  return state?.map.width === 100 && state.map.height === 100 && state.map.layout === 'diorama' ? state : null
}

export function beginAttempt(lesson: Lesson, progress: AcademyProgress): Attempt | undefined {
  if (!lessonById(lesson.id) || lesson.prerequisites?.some(id => !progress.completed[id])) return
  return { lesson: lesson.id, version: lesson.version, step: 0, checked: [], hint: 0, status: 'active' }
}

export function checkAnswers(lesson: Lesson, attempt: Attempt, context: LessonContext): boolean[] {
  const step = lesson.steps[attempt.step]
  return step?.kind === 'action' ? step.checks.map(({ test, remember }, index) =>
    Boolean(remember && attempt.checked.includes(index)) || test({ ...context, evidence: attempt.evidence })) : []
}

export function progressStep(progress: AcademyProgress, context: LessonContext, acknowledge = false): AcademyProgress {
  const attempt = progress.active
  const lesson = attempt && lessonById(attempt.lesson)
  if (!lesson || !attempt || attempt.version !== lesson.version) return progress
  if (attempt.result) return acknowledge ? { ...progress, active: { ...attempt, result: undefined } } : progress
  if (attempt.status !== 'active') return progress
  const step = lesson.steps[attempt.step]
  if (!step) return progress
  if (step.kind === 'reading' && !acknowledge) return progress
  if (step.kind === 'action') {
    const answers = checkAnswers(lesson, attempt, context)
    if (!answers.length) return progress
    if (!answers.every(Boolean)) {
      const checked = step.checks.flatMap(({ remember }, index) => remember && answers[index] ? [index] : [])
      return checked.length === attempt.checked.length ? progress : { ...progress, active: { ...attempt, checked } }
    }
  }
  const next: Attempt = { ...attempt, step: attempt.step + 1, hint: 0, checked: [] }
  if (step.kind === 'action') {
    const observed = { ...context, evidence: attempt.evidence }
    next.result = step.checks.map(({ label, outcome }) => typeof outcome === 'function' ? outcome(observed) : outcome ?? label)
    if (step.capture) next.evidence = { ...attempt.evidence, ...step.capture(observed) }
  }
  if (next.step < lesson.steps.length) return { ...progress, active: next }
  lesson.onComplete?.(context)
  return { ...progress, active: { ...next, status: 'completed' }, completed: { ...progress.completed, [lesson.id]: lesson.version } }
}

export function skipAttempt(progress: AcademyProgress): AcademyProgress {
  const active = progress.active
  if (!active || active.status !== 'active') return progress
  return { ...progress, active: { ...active, status: 'skipped', result: undefined }, skipped: { ...progress.skipped, [active.lesson]: active.version } }
}

export function lessonStatus(lesson: Lesson, progress: AcademyProgress): string {
  if (progress.completed[lesson.id]) return progress.completed[lesson.id] < lesson.version ? '更新あり' : '修了'
  if (progress.skipped[lesson.id]) return 'スキップ'
  if (progress.active?.lesson === lesson.id && progress.active.status === 'active') return '進行中'
  return '未開始'
}
