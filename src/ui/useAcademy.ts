import { useEffect, useRef, useState } from 'react'
import { academyGame, createAcademyCity } from '../learning/AcademyCity'
import { academyLessons, lessonById, lessonContext } from '../learning/AcademyLessons'
import { beginAttempt, checkAnswers, progressStep, readProgress, resumeState, skipAttempt, writeProgress, type AcademyProgress } from '../learning/AcademyProgress'
import type { GameState } from '../sim/types'
import type { CityController } from './useCity'

export function useAcademy(city: CityController) {
  const [progress, setProgress] = useState(readProgress)
  const saved = useRef(progress)
  const live = useRef(city)
  const checkpoint = useRef('')
  live.current = city

  function save(next = saved.current, state = live.current.state, force = true) {
    if (!next.active) return false
    const { lesson, step, status, hint, checked, result } = next.active
    const key = `${lesson}:${step}:${status}:${hint}:${checked.join()}:${Boolean(result)}:${state.day}:${state.revision}`
    if (!force && checkpoint.current === key) return true
    const ok = writeProgress(next, state)
    if (ok) checkpoint.current = key
    return ok
  }

  function update(next: AcademyProgress, state = live.current.state) {
    saved.current = next
    setProgress(next)
    if (!save(next, state)) live.current.toast({ ok: false, message: '保存領域を使えないため、学園の進捗を保存できません。' })
  }

  function start(id: string, reset = false) {
    const lesson = lessonById(id)
    if (!lesson) return false
    const next = beginAttempt(lesson, saved.current)
    if (!next) return false
    const game = createAcademyCity(lesson.scenario)
    if (reset) lesson.onReset?.(game.state)
    game.state.map.center = { ...lesson.station }
    live.current.openAcademy(game)
    update({ ...saved.current, active: next, snapshot: undefined }, game.state)
    return true
  }

  function enter(id?: string) {
    const stored = live.current.isAcademy ? saved.current : readProgress()
    if (id && id !== stored.active?.lesson) return start(id)
    if (live.current.isAcademy) return true
    saved.current = stored
    const state = resumeState(stored)
    if (state) {
      const lesson = lessonById(stored.active!.lesson)!
      const game = academyGame(state)
      game.state.map.center = { ...lesson.station }
      live.current.openAcademy(game)
      setProgress(stored)
      return true
    }
    return start(stored.active?.lesson ?? academyLessons[0].id) || start(academyLessons[0].id)
  }

  function context() {
    const current = live.current
    return lessonContext(current.state, {
      actions: [...current.learningActions.current], side: current.side, overlay: current.overlay,
      selected: current.selected, light: current.light,
    })
  }

  const attempt = progress.active
  const lesson = attempt && lessonById(attempt.lesson)
  const stepIndex = attempt ? attempt.step - Number(Boolean(attempt.result)) : 0
  const step = attempt && (attempt.result || attempt.status === 'active') ? lesson?.steps[stepIndex] : undefined
  const answers = city.isAcademy && attempt && lesson && !attempt.result && step?.kind === 'action' ? checkAnswers(lesson, attempt, context()) : []

  function advance(acknowledge = false) {
    if (!live.current.isAcademy) return
    const before = saved.current
    const next = progressStep(before, context(), acknowledge)
    if (next === before) return
    if (next.active?.step !== before.active?.step) live.current.setSpeed(0)
    update(next)
  }

  useEffect(() => {
    if (city.isAcademy) advance()
  }, [city.isAcademy, city.state, city.state.day, city.state.revision, city.side, city.overlay, city.selected, city.light, city.learningActions.current.size, attempt])

  useEffect(() => {
    if (!city.isAcademy) return
    city.academySaver.current = () => save()
    const flush = () => { save(saved.current, live.current.state, false) }
    const timer = window.setInterval(flush, 1500)
    const hidden = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      city.academySaver.current = undefined
      window.clearInterval(timer)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [city.isAcademy])

  return {
    progress, attempt, lesson, step, stepIndex, answers, enter, start, flush: () => save(), acknowledge: () => advance(true),
    reset: () => lesson ? start(lesson.id, true) : false,
    skip: () => { const next = skipAttempt(saved.current); if (next !== saved.current) update(next) },
    reveal: () => { const current = saved.current; if (current.active) update({ ...current, active: { ...current.active, hint: current.active.hint + 1 } }) },
  }
}

export type AcademyController = ReturnType<typeof useAcademy>
