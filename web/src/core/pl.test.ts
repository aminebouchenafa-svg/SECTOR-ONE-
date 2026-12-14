import { describe, it, expect } from 'vitest'
import { newPipeline, plCanAdvance, plNextAction, plProgress, type PlLesson } from './pl'

const L = (n: number, hours: number, status: PlLesson['status'] = 'DONE'): PlLesson[] => Array.from({ length: n }, () => ({ status, hours }))

describe('Parcours PL', () => {
  it('seuil : 25 leçons OU 100 heures', () => {
    expect(plProgress(L(24, 3)).reached).toBe(false)
    expect(plProgress(L(25, 1)).reason).toBe('25 leçons')
    expect(plProgress(L(20, 5)).reason).toBe('100 heures')
    expect(plProgress([...L(10, 4), ...L(5, 9, 'PLANNED')]).hours).toBe(40)
  })
  it('enchaînement des étapes, jamais automatique', () => {
    const p = newPipeline()
    expect(plCanAdvance(p, L(10, 2))).toBe(false)
    expect(plCanAdvance(p, L(25, 2))).toBe(true)
    p.stage = 'CHECKNAV'
    expect(plNextAction(p, [])).toBe("Renseigner l'instructeur désigné par la NAC.")
    p.nacInstructor = 'INSTR NAC'; p.checkNav.status = 'DONE'
    expect(plNextAction(p, [])).toBe('Programmer / effectuer : vol local.')
    p.volLocal.status = 'DONE'
    expect(plCanAdvance(p, [])).toBe(true)
    p.stage = 'EVAL'
    expect(p.evals).toHaveLength(5)
    expect(plNextAction(p, [])).toBe("Vol d'évaluation 1 : choisir l'instructeur évaluateur.")
    p.evals.forEach((e) => { e.status = 'DONE'; e.instructor = 'EVAL X' })
    expect(plCanAdvance(p, [])).toBe(true)
    p.stage = 'COLLEGE'
    expect(plCanAdvance(p, [])).toBe(false)
    p.college.result = 'FAVORABLE'
    expect(plCanAdvance(p, [])).toBe(true)
    p.stage = 'SORTIE'; p.exit.kind = 'DE_NG'
    expect(plNextAction(p, [])).toBe('Sorti du secteur : Direct Entry NG.')
  })
})
