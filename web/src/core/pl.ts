// Parcours de l'instruction PL (terminologie interne conservée, critères indiqués par l'utilisateur) :
// PL (25 leçons OU 100 heures) → check-nav + vol local (instructeur désigné par la NAC) → 5 vols d'évaluation
// avec les instructeurs évaluateurs de l'année → collège → sortie du secteur (QT ATR ou Direct Entry NG).
// L'application SUIT le parcours ; elle ne décide jamais d'une aptitude : chaque passage d'étape est validé par l'utilisateur.

export type PlStage = 'PL' | 'CHECKNAV' | 'EVAL' | 'COLLEGE' | 'SORTIE'
export const PL_STAGES: { id: PlStage; label: string }[] = [
  { id: 'PL', label: 'Leçons PL' }, { id: 'CHECKNAV', label: 'Check-nav & vol local' }, { id: 'EVAL', label: "Vols d'évaluation" },
  { id: 'COLLEGE', label: 'Collège' }, { id: 'SORTIE', label: 'Sortie du secteur' }
]
export type PlEventStatus = 'TODO' | 'PLANNED' | 'DONE' | 'CANCELLED'
export interface PlEvent { date: string | null; instructor: string; status: PlEventStatus; comment: string }
export interface PlEval extends PlEvent { n: number }
export interface PlPipeline {
  stage: PlStage
  nacInstructor: string
  checkNav: PlEvent
  volLocal: PlEvent
  evals: PlEval[]
  college: { date: string | null; result: 'PENDING' | 'FAVORABLE' | 'DEFAVORABLE' | null; comment: string }
  exit: { kind: 'QT_ATR' | 'DE_NG' | null; date: string | null; comment: string }
}
export interface PlThresholds { lessons: number; hours: number; evalFlights: number }
export const DEFAULT_PL_THRESHOLDS: PlThresholds = { lessons: 25, hours: 100, evalFlights: 5 }

const ev = (): PlEvent => ({ date: null, instructor: '', status: 'TODO', comment: '' })
export function newPipeline(th: PlThresholds = DEFAULT_PL_THRESHOLDS): PlPipeline {
  return { stage: 'PL', nacInstructor: '', checkNav: ev(), volLocal: ev(), evals: Array.from({ length: th.evalFlights }, (_, k) => ({ n: k + 1, ...ev() })),
    college: { date: null, result: null, comment: '' }, exit: { kind: null, date: null, comment: '' } }
}

export interface PlLesson { status: PlEventStatus; hours?: number | null }
/** Avancement des leçons PL : nombre de leçons effectuées et heures cumulées ; seuil atteint si l'un des deux l'est. */
export function plProgress(lessons: PlLesson[], th: PlThresholds = DEFAULT_PL_THRESHOLDS) {
  const done = lessons.filter((l) => l.status === 'DONE')
  const hours = Math.round(done.reduce((a, l) => a + (Number(l.hours) || 0), 0) * 10) / 10
  const byLessons = done.length >= th.lessons, byHours = hours >= th.hours
  return { lessons: done.length, hours, reached: byLessons || byHours, reason: byLessons ? `${th.lessons} leçons` : byHours ? `${th.hours} heures` : null }
}

/** Prochaine action suggérée (texte), selon l'étape en cours. Rien n'est validé automatiquement. */
export function plNextAction(p: PlPipeline, lessons: PlLesson[], th: PlThresholds = DEFAULT_PL_THRESHOLDS): string {
  const pr = plProgress(lessons, th)
  switch (p.stage) {
    case 'PL':
      return pr.reached ? `Seuil PL atteint (${pr.reason}) : désigner l'instructeur NAC, puis passer à l'étape « Check-nav & vol local ».`
        : `Leçons PL : ${pr.lessons}/${th.lessons} leçons · ${pr.hours}/${th.hours} h.`
    case 'CHECKNAV': {
      if (!p.nacInstructor.trim()) return "Renseigner l'instructeur désigné par la NAC."
      const todo = [p.checkNav.status !== 'DONE' && 'check-nav', p.volLocal.status !== 'DONE' && 'vol local'].filter(Boolean)
      return todo.length ? `Programmer / effectuer : ${todo.join(' et ')}.` : "Check-nav et vol local effectués : passer aux vols d'évaluation."
    }
    case 'EVAL': {
      const done = p.evals.filter((e) => e.status === 'DONE').length
      const noEval = p.evals.find((e) => e.status !== 'DONE' && !e.instructor.trim())
      if (done >= p.evals.length) return `${done}/${p.evals.length} vols d'évaluation effectués : programmer le passage au collège.`
      return noEval ? `Vol d'évaluation ${noEval.n} : choisir l'instructeur évaluateur.` : `Vols d'évaluation : ${done}/${p.evals.length} effectués.`
    }
    case 'COLLEGE':
      return p.college.result === 'FAVORABLE' ? 'Collège favorable : renseigner la sortie du secteur (QT ATR ou Direct Entry NG).'
        : p.college.result === 'DEFAVORABLE' ? 'Collège défavorable : décision et suite à renseigner par vous.'
          : p.college.date ? `Collège programmé le ${p.college.date}.` : 'Programmer le passage au collège.'
    case 'SORTIE':
      return p.exit.kind ? `Sorti du secteur : ${p.exit.kind === 'QT_ATR' ? 'QT ATR' : 'Direct Entry NG'}${p.exit.date ? ` (${p.exit.date})` : ''}.` : 'Renseigner la sortie : QT ATR ou Direct Entry NG.'
  }
}

/** L'étape suivante peut être proposée (jamais imposée). */
export function plCanAdvance(p: PlPipeline, lessons: PlLesson[], th: PlThresholds = DEFAULT_PL_THRESHOLDS): boolean {
  switch (p.stage) {
    case 'PL': return plProgress(lessons, th).reached
    case 'CHECKNAV': return !!p.nacInstructor.trim() && p.checkNav.status === 'DONE' && p.volLocal.status === 'DONE'
    case 'EVAL': return p.evals.every((e) => e.status === 'DONE')
    case 'COLLEGE': return p.college.result === 'FAVORABLE'
    case 'SORTIE': return false
  }
}
