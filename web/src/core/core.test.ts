import { describe, it, expect } from 'vitest'
import { findDates, makeDay, type DateContext } from './dates'
import { RuleBasedAnalyzer } from './analyzer'
import { Cat } from './model'
import { fuzzyContains, fold } from './text'
import { lcExpiry, DEFAULT_LC_RULE, parseLineCheckCSV, parseSimCode, qtProgress, parseSimPlanningCSV, matchCases, anonymize, reminderTrigger, similarPeople } from './rules'

// Données FICTIVES. Lundi 14 décembre 2026, 10 h 00.
const now = new Date(2026, 11, 14, 10, 0)
const ctx: DateContext = { today: '2026-12-14', currentHour: 10, now }
const first = (t: string) => findDates(t, ctx)[0]
const analyzer = new RuleBasedAnalyzer(ctx)

const FULL = "Aujourd'hui, j'ai plusieurs choses à noter. Pour le simulateur, le commandant Benali souhaite permuter sa séance du 22 décembre avec le commandant Amrani prévu le 24 décembre. Il faut vérifier la disponibilité de l'instructeur et contacter la programmation. Rappelle-moi trois jours avant. Ensuite, je dois récupérer le Line Check du commandant Karim avant vendredi. Concernant le CRM, il faut confirmer l'instructeur pour le cours du 28 décembre. Et pour les vols d'évaluation, le commandant Ali a terminé son troisième vol. Il lui reste deux vols à programmer."

describe('Dates en français', () => {
  it('demain à 10 heures', () => {
    const r = findDates('Appeler la programmation demain à 10 heures.', ctx)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ day: '2026-12-15', hour: 10, minute: 0 })
  })
  it('jour + mois sans année', () => expect(first('la séance du 22 décembre')).toMatchObject({ day: '2026-12-22', qualifier: 'event' }))
  it('mois passé lointain → année suivante', () => expect(first('le 5 janvier').day).toBe('2027-01-05'))
  it('dans trois jours / deux semaines', () => {
    expect(first('Rappelle-moi dans trois jours').day).toBe('2026-12-17')
    expect(first('dans 2 semaines').day).toBe('2026-12-28')
  })
  it('avant vendredi = échéance avec note', () => {
    const r = first('récupérer le document avant vendredi')
    expect(r).toMatchObject({ day: '2026-12-18', qualifier: 'deadline' })
    expect(r.note).toBeTruthy()
  })
  it('vendredi prochain est ambigu', () => expect(first('vendredi prochain')).toMatchObject({ day: '2026-12-18', isAmbiguous: true }))
  it('hier = date passée, distincte de la date annoncée', () => {
    const r = findDates("Hier, on m'a demandé de programmer une séance pour lundi prochain.", ctx)
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ day: '2026-12-13', qualifier: 'past' })
    expect(r[1]).toMatchObject({ day: '2026-12-21', isAmbiguous: true })
  })
  it('déplacée au 24', () => expect(first('Finalement, la séance est déplacée au 24.').day).toBe('2026-12-24'))
  it('jour seul passé → mois suivant', () => expect(first('on se voit le 3')).toMatchObject({ day: '2027-01-03', isAmbiguous: true }))
  it('format numérique', () => {
    expect(first('séance le 22/12').day).toBe('2026-12-22')
    expect(first('contrôle du 03/02/2027').day).toBe('2027-02-03')
  })
  it('jour de semaine incohérent', () => expect(first('lundi 22 décembre').isAmbiguous).toBe(true))
  it('« deux heures avant » n’est pas une heure', () => expect(findDates('rappelle-moi deux heures avant', ctx)).toHaveLength(0))
  it('dates impossibles rejetées', () => {
    expect(makeDay(2027, 2, 30)).toBeNull()
    expect(makeDay(2026, 13, 1)).toBeNull()
  })
})

describe('Analyse locale (règles)', () => {
  it('exemple complet §10 → 4 dossiers distincts', () => {
    const res = analyzer.analyze(FULL)
    expect(res.items.map((i) => i.title)).toHaveLength(4)
    const [sim, lc, crm, ev] = res.items
    expect(sim.title).toBe('Permutation Benali / Amrani')
    expect(sim.subcategory).toBe('Permutation')
    expect(sim.eventDates).toEqual(['2026-12-22', '2026-12-24'])
    expect(sim.status).toBe('WAITING_CONFIRMATION')
    expect(sim.people).toEqual(['Cdt Benali', 'Cdt Amrani'])
    expect(sim.tasks.filter((t) => t.origin === 'EXPLICIT').map((t) => t.title)).toEqual(["Vérifier la disponibilité de l'instructeur", 'Contacter la programmation'])
    expect(sim.tasks.some((t) => t.origin === 'SUGGESTED' && t.title === 'Informer les pilotes')).toBe(true)
    expect(sim.reminders[0]).toMatchObject({ type: 'RELATIVE', offsetDays: -3, referenceDate: '2026-12-22' })
    expect(sim.ambiguities.some((a) => a.includes('date de référence'))).toBe(true)
    // Rappel proposé : 19 décembre.
    expect(reminderTrigger(sim.reminders[0], { defaultHour: 8, defaultMinute: 0 })!.getDate()).toBe(19)

    expect(lc.title).toBe('Récupération du Line Check du Cdt Karim')
    expect(lc.tasks[0]).toMatchObject({ title: 'Récupérer le Line Check du commandant Karim', dueDate: '2026-12-18' })
    expect(lc.deadline).toBe('2026-12-18')
    expect(lc.status).toBe('TODO')
    expect(lc.ambiguities.length).toBeGreaterThan(0)

    expect(crm.title).toBe('Confirmation instructeur CRM')
    expect(crm.eventDates).toEqual(['2026-12-28'])
    expect(crm.status).toBe('WAITING_CONFIRMATION')

    expect(ev.progress).toEqual({ completed: 3, total: 5 })
    expect(ev.status).toBe('IN_PROGRESS')
    expect(ev.tasks.some((t) => t.title === 'Programmer les 2 vols restants' && t.origin === 'EXPLICIT')).toBe(true)
    expect(ev.people).toEqual(['Cdt Ali'])
    expect(res.engine).toBe('Analyse locale (règles)')
  })
  it('mémo simple', () => {
    const [item] = analyzer.analyze('Simulateur, appeler la programmation demain à 10 heures.').items
    expect(item.category).toBe(Cat.simulator)
    expect(item.tasks[0]).toMatchObject({ title: 'Appeler la programmation', dueDate: '2026-12-15' })
    expect(item.reminders[0]).toMatchObject({ date: '2026-12-15', time: '10:00' })
    expect(item.requiresConfirmation).toBe(true)
  })
  it('information sans action', () => {
    const r = analyzer.analyze('Note simplement cette information, je ne veux pas de rappel. La salle B sera repeinte en janvier.')
    expect(r.items.length).toBeGreaterThan(0)
    expect(r.items.every((i) => !i.reminders.length && !i.tasks.length)).toBe(true)
  })
  it('relance', () => {
    const [item] = analyzer.analyze("J'ai demandé à la programmation de confirmer la permutation du commandant Benali. Relance-moi dans deux jours si je n'ai pas reçu de réponse.").items
    expect(item.kind).toBe('FOLLOW_UP')
    expect(item.followUp).toMatchObject({ recipient: 'La programmation', followUpDate: '2026-12-16' })
    expect(item.status).toBe('WAITING_RESPONSE')
    expect(item.reminders[0].type).toBe('FOLLOW_UP')
  })
  it('annulation', () => {
    const [item] = analyzer.analyze('Simulateur : la séance du commandant Haddad du 22 décembre est annulée.').items
    expect(item.status).toBe('CANCELLED')
    expect(item.subcategory).toBe('Annulation')
  })
  it('consigne de classement', () => expect(analyzer.analyze('Penser à vérifier le planning. Mets ça dans les simulateurs.').items[0].category).toBe(Cat.simulator))
  it('urgence', () => expect(analyzer.analyze("C'est urgent, il faut envoyer le compte rendu au directeur des opérations.").items[0].priority).toBe('HIGH'))
  it('« pas urgent » = faible', () => expect(analyzer.analyze("Pas urgent, il faut relire le syllabus.").items[0].priority).toBe('LOW'))
  it('mémo vide', () => expect(analyzer.analyze('   ').items).toHaveLength(0))
})

describe('Outils', () => {
  it('recherche tolérante', () => {
    expect(fuzzyContains('Permutation Benali / Amrani', 'benalli')).toBe(true)
    expect(fuzzyContains('Séance déplacée', 'seance')).toBe(true)
    expect(fuzzyContains('CRM', 'zftt')).toBe(false)
    expect(fold('Été').length).toBe(3)
  })
  it('rapprochement d’un dossier existant', () => {
    const m = matchCases({ title: 'Permutation Benali', people: ['Cdt Benali'], category: Cat.simulator, subcategory: 'Permutation' },
      [{ id: 'a', title: 'Permutation Benali / Amrani', category: Cat.simulator, people: ['Cdt Benali', 'Cdt Amrani'], status: 'WAITING_CONFIRMATION' },
        { id: 'b', title: 'Cours CRM', category: Cat.groundCourses, people: [], status: 'TODO' }])
    expect(m.map((x) => x.caseID)).toEqual(['a'])
  })
  it('pseudonymisation', () => {
    const r = anonymize('Le commandant Benali, matricule 123456, en 2026.')
    expect(r.text).toBe('Le commandant [PERSONNE_1], matricule [MATRICULE_1], en 2026.')
  })
  it('doublons de personnes signalés', () => {
    const p = [{ id: '1', firstName: 'A', lastName: 'Benali' }, { id: '2', firstName: 'A.', lastName: 'Benalli' }, { id: '3', firstName: 'B', lastName: 'Karim' }]
    expect(similarPeople(p).map(([a, b]) => a.id + b.id)).toEqual(['12'])
    const q = [{ id: '1', firstName: 'Golf', lastName: 'PILOTE' }, { id: '2', firstName: 'Hotel', lastName: 'PILOTE' }, { id: '3', firstName: 'Golf', lastName: 'PILOTE', employeeNumber: '9' }, { id: '4', firstName: 'Golf', lastName: 'PILOTE', employeeNumber: '8' }]
    expect(similarPeople(q).map(([a, b]) => a.id + b.id)).toEqual(['13', '14'])
  })
})

describe('Line Checks et simulateur', () => {
  it('échéance LC : fin du mois + 12 mois', () => {
    expect(lcExpiry(DEFAULT_LC_RULE, '2026-03-10')).toBe('2027-03-31')
    // Renouvellement dans les 3 derniers mois : validité depuis l'ancienne échéance.
    expect(lcExpiry(DEFAULT_LC_RULE, '2027-02-05', '2027-03-31')).toBe('2028-03-31')
    expect(DEFAULT_LC_RULE.validatedByUser).toBe(false)
  })
  it('import CSV avec codes OK / PP / LC pas', () => {
    const csv = 'N°;Matricule;Nom;Base;Dernier LC;Date prévue;Statut;Observation;Population\n1;·;PILOTE ALPHA;ALG;10.03.26;05.12.26;OK;;CDB\n2;;PILOTE BRAVO;;;20.12.26;;;\n3;;PILOTE CHARLIE;;;?;PP;;FO\n4;;PILOTE DELTA;;;;;LC pas;'
    const rows = parseLineCheckCSV(csv, '2026-12-14')
    expect(rows.map((r) => r.status)).toEqual(['OK', 'PROG', 'PP', 'LC_PAS'])
    expect(rows[0].lastCheck).toBe('2026-03-10')
    expect(rows[2].population).toBe('FO')
  })
  it('codes de séance simulateur', () => {
    expect(parseSimCode('PEQ 35 FBS 2')).toMatchObject({ kind: 'FBS', crewNumber: 35, lesson: 2 })
    expect(parseSimCode('CDB:ALPHA+FO:BRAVO')).toMatchObject({ kind: 'RECURRENT', participants: ['ALPHA', 'BRAVO'] })
    expect(parseSimCode('none')).toBeNull()
  })
  it('progression QT', () => {
    const s = [{ day: '2026-12-10', code: parseSimCode('PEQ 7 FBS 1')! }, { day: '2026-12-16', code: parseSimCode('PEQ 7 FBS 2')! }]
    const p = qtProgress(s, 7, '2026-12-14')
    expect(p.completedCount).toBe(1)
    expect(p.next?.id).toBe('FBS2')
  })
  it('import du planning simulateur', () => {
    const e = parseSimPlanningCSV('LUN;14/12/2026;INSTR A;INSTR B\n;;PEQ 35 FBS 2;none', '2026-12-14')
    expect(e).toHaveLength(1)
    expect(e[0]).toMatchObject({ day: '2026-12-14', slot: 1, instructor: 'INSTR A' })
  })
  it('« Rappelle-moi de … » sur un autre sujet ouvre un nouveau dossier ; « Rappelle-moi trois jours avant » reste rattaché', () => {
    const a = analyzer
    const r1 = a.analyze('Simulateur, appeler la programmation demain à 10 heures. Rappelle-moi de récupérer le Line Check du commandant Alpha avant vendredi.')
    expect(r1.items.map((i) => i.category)).toEqual([Cat.simulator, Cat.lineChecks])
    const r2 = a.analyze('Simulateur : séance du commandant Alpha le 22 décembre. Rappelle-moi trois jours avant.')
    expect(r2.items).toHaveLength(1)
  })
})
