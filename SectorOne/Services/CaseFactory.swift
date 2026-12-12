import Foundation
import SwiftData
import Observation
import SectorOneCore

/// Brouillon modifiable d'une proposition d'analyse, présenté à l'écran de
/// validation. Rien n'est écrit en base avant `CaseFactory.commit`.
@Observable
final class ReviewDraft {
    @Observable
    final class Entry: Identifiable {
        let id = UUID()
        var include = true
        var item: AnalysisItem
        /// Tâches retenues : explicites cochées par défaut, suggestions décochées.
        var selectedTaskIDs: Set<UUID>
        var selectedReminderIDs: Set<UUID>
        /// nil = nouveau dossier ; sinon mise à jour du dossier existant choisi.
        var targetCaseID: UUID?
        var updateStatus = true

        init(item: AnalysisItem) {
            self.item = item
            self.selectedTaskIDs = Set(item.tasks.filter { $0.origin == .explicit }.map(\.id))
            self.selectedReminderIDs = Set(item.reminders.map(\.id))
        }
    }

    var entries: [Entry]
    var memoTitle: String
    let informationDate: DayDate?

    init(result: AnalysisResult) {
        self.entries = result.items.map(Entry.init)
        self.memoTitle = result.memoTitle
        self.informationDate = result.informationDate
    }

    var includedCount: Int { entries.filter(\.include).count }
}

@MainActor
enum CaseFactory {
    struct CommitSummary {
        var createdCases = 0, updatedCases = 0, tasks = 0, reminders = 0, events = 0
    }

    /// Crée ou met à jour les dossiers validés par l'utilisateur.
    @discardableResult
    static func commit(_ draft: ReviewDraft, memo: Memo, context: ModelContext) -> CommitSummary {
        var summary = CommitSummary()
        let profile = context.profile
        let tz = profile.timeZone
        let planner = ReminderPlanner(timeZone: tz, defaultHour: profile.defaultReminderHour, defaultMinute: profile.defaultReminderMinute)

        for entry in draft.entries where entry.include {
            let item = entry.item
            let category = context.category(code: item.category) ?? context.category(code: CategoryCode.general)
            let trainingCase: TrainingCase
            var isNew = true

            if let targetID = entry.targetCaseID,
               let existing = try? context.fetch(FetchDescriptor<TrainingCase>(predicate: #Predicate { $0.id == targetID })).first {
                trainingCase = existing
                isNew = false
                let stamp = Date().formatted(date: .abbreviated, time: .shortened)
                existing.caseDescription += (existing.caseDescription.isEmpty ? "" : "\n\n") + "— Mise à jour du \(stamp) —\n\(item.sourceExcerpt)"
                if entry.updateStatus && existing.status != item.status {
                    ActivityLogger.log(context, entityID: existing.id, type: "case", action: "statut",
                                       from: existing.status.label, to: item.status.label)
                    existing.status = item.status
                }
                existing.updatedAt = Date()
                summary.updatedCases += 1
            } else {
                trainingCase = TrainingCase(title: item.title, category: category)
                trainingCase.caseDescription = item.sourceExcerpt
                trainingCase.status = item.status
                trainingCase.priority = item.priority
                trainingCase.subcategoryName = item.subcategory
                trainingCase.isInformation = item.kind == .information
                trainingCase.isDemo = memo.isDemo
                context.insert(trainingCase)
                summary.createdCases += 1
            }

            // Dates
            let clock = parseClockTime(item.eventTime)
            if let first = item.eventDates.first {
                trainingCase.eventDate = first.date(hour: clock?.hour ?? 12, minute: clock?.minute ?? 0, timeZone: tz)
                trainingCase.hasEventTime = clock != nil
            }
            if item.eventDates.count > 1 { trainingCase.secondaryEventDate = item.eventDates[1].date(timeZone: tz) }
            if let deadline = item.deadline {
                trainingCase.dueDate = deadline.date(hour: 18, minute: 0, timeZone: tz)
            }
            if let p = item.progress {
                trainingCase.progressCompleted = p.completed
                trainingCase.progressTotal = p.total
            }
            if let fu = item.followUp {
                trainingCase.followUpRecipient = fu.recipient
                trainingCase.followUpRequestDate = (fu.requestDate ?? draft.informationDate)?.date(timeZone: tz)
                trainingCase.followUpNextDate = fu.followUpDate?.date(hour: profile.defaultReminderHour, timeZone: tz)
            }
            trainingCase.ambiguityNotes = item.ambiguities
            trainingCase.summary = item.title

            // Personnes : rattachement par nom exact uniquement (jamais de fusion approximative).
            for name in item.people {
                let person = findOrCreatePerson(name, context: context)
                if !(trainingCase.people ?? []).contains(where: { $0.id == person.id }) {
                    trainingCase.people = (trainingCase.people ?? []) + [person]
                }
            }

            // Mémo source
            if !(trainingCase.memos ?? []).contains(where: { $0.id == memo.id }) {
                trainingCase.memos = (trainingCase.memos ?? []) + [memo]
            }

            // Tâches
            var createdTasks: [TaskItem] = []
            let baseOrder = trainingCase.tasks?.count ?? 0
            for (i, t) in item.tasks.enumerated() where entry.selectedTaskIDs.contains(t.id) {
                let task = TaskItem(title: t.title)
                task.originRaw = t.origin.rawValue
                task.trainingCase = trainingCase
                task.category = category
                task.priority = item.priority
                task.sortOrder = baseOrder + i
                task.personName = item.people.first
                task.isDemo = memo.isDemo
                if let due = t.dueDate {
                    task.dueDate = due.date(hour: 18, minute: 0, timeZone: tz)
                }
                context.insert(task)
                createdTasks.append(task)
                summary.tasks += 1
            }
            // Heure de tâche dictée (« demain à 10 h ») : portée par le rappel absolu associé.
            for r in item.reminders where r.type == .absolute {
                if let task = createdTasks.first(where: { $0.dueDate.map { DayDate(date: $0, timeZone: tz) } == r.date }),
                   let c = parseClockTime(r.time), let date = r.date {
                    task.dueDate = date.date(hour: c.hour, minute: c.minute, timeZone: tz)
                    task.hasDueTime = true
                }
            }

            // Événements d'agenda
            for (index, day) in item.eventDates.enumerated() {
                let hasTime = index == 0 && clock != nil
                let start = day.date(hour: hasTime ? clock!.hour : 9, minute: hasTime ? clock!.minute : 0, timeZone: tz)
                let alreadyThere = (trainingCase.events ?? []).contains { DayDate(date: $0.startDate, timeZone: tz) == day }
                guard !alreadyThere else { continue }
                let event = AgendaEvent(title: item.title, kind: eventKind(for: item.category), startDate: start, isAllDay: !hasTime)
                if hasTime { event.endDate = start.addingTimeInterval(4 * 3600) }
                event.category = category
                event.trainingCase = trainingCase
                if item.status == .cancelled { event.statusRaw = "CANCELLED" }
                event.isDemo = memo.isDemo
                context.insert(event)
                summary.events += 1
            }
            if let deadline = item.deadline, !item.eventDates.contains(deadline) {
                let event = AgendaEvent(title: "Échéance – \(item.title)", kind: .deadline, startDate: deadline.date(hour: 9, timeZone: tz), isAllDay: true)
                event.category = category
                event.trainingCase = trainingCase
                context.insert(event)
                summary.events += 1
            }

            // Rappels (date calculée par le code, jamais par le modèle)
            for r in item.reminders where entry.selectedReminderIDs.contains(r.id) {
                guard let trigger = planner.triggerDate(for: r, fallbackReference: item.eventDates.first, eventTime: item.eventTime),
                      trigger > Date() else { continue }
                let linkedTask = r.type == .absolute ? createdTasks.first { $0.dueDate.map { DayDate(date: $0, timeZone: tz) } == r.date } : nil
                let reminder = ReminderItem(title: r.type == .followUp ? "Relance – \(item.title)" : item.title,
                                            triggerDate: trigger,
                                            linkedEntityID: linkedTask?.id ?? trainingCase.id,
                                            linkedEntityType: linkedTask != nil ? "task" : "case")
                reminder.kindRaw = r.type.rawValue
                reminder.body = linkedTask?.title ?? item.tasks.first(where: { entry.selectedTaskIDs.contains($0.id) })?.title ?? item.title
                reminder.relativeOffsetDays = r.offsetDays
                reminder.relativeOffsetHours = r.offsetHours
                reminder.referenceDate = (r.referenceDate ?? (r.type == .relative ? item.eventDates.first : nil))?.date(timeZone: tz)
                reminder.status = .scheduled
                context.insert(reminder)
                summary.reminders += 1
            }

            ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: isNew ? "création" : "mise à jour",
                               to: "Depuis le mémo « \(memo.displayTitle) »")
        }

        memo.title = draft.memoTitle
        memo.pendingAnalysisJSON = nil
        memo.processingStatus = .validated
        try? context.save()
        Task { await NotificationService.shared.resync() }
        return summary
    }

    static func findOrCreatePerson(_ displayName: String, context: ModelContext) -> Person {
        let parts = displayName.split(separator: " ").map(String.init)
        let rank = parts.count > 1 ? parts.dropLast().joined(separator: " ") : ""
        let lastName = parts.last ?? displayName
        let folded = TextNormalizer.fold(lastName)
        let all = (try? context.fetch(FetchDescriptor<Person>())) ?? []
        if let match = all.first(where: { TextNormalizer.fold($0.lastName) == folded && TextNormalizer.fold($0.rank) == TextNormalizer.fold(rank) }) {
            return match
        }
        let person = Person(rank: rank, lastName: lastName)
        context.insert(person)
        return person
    }

    static func eventKind(for categoryCode: String) -> EventKind {
        switch categoryCode {
        case CategoryCode.simulator: return .simulator
        case CategoryCode.groundCourses: return .groundCourse
        case CategoryCode.evaluationFlights: return .evaluationFlight
        case CategoryCode.lineChecks: return .lineCheck
        case CategoryCode.lineTraining, CategoryCode.plTraining: return .instructionFlight
        case CategoryCode.qualifications: return .qualification
        case CategoryCode.administration: return .meeting
        default: return .other
        }
    }

    // MARK: - Opérations courantes (création manuelle, annulation, déplacement)

    /// Annulation d'un dossier : historique conservé, rappels désactivés APRÈS confirmation (§10, test 10).
    static func cancel(_ trainingCase: TrainingCase, disableReminders: Bool, context: ModelContext) {
        ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: "statut",
                           from: trainingCase.status.label, to: CaseStatus.cancelled.label)
        trainingCase.status = .cancelled
        for event in trainingCase.events ?? [] { event.statusRaw = "CANCELLED" }
        if disableReminders {
            for r in reminders(for: trainingCase, context: context) where r.status == .scheduled || r.status == .pendingSlot {
                r.status = .disabled
                NotificationService.shared.cancel(r)
            }
        }
        try? context.save()
        Task { await NotificationService.shared.resync() }
    }

    /// Rappels liés au dossier et à ses tâches.
    static func reminders(for trainingCase: TrainingCase, context: ModelContext) -> [ReminderItem] {
        var ids = Set((trainingCase.tasks ?? []).map(\.id))
        ids.insert(trainingCase.id)
        let all = (try? context.fetch(FetchDescriptor<ReminderItem>(sortBy: [SortDescriptor(\.triggerDate)]))) ?? []
        return all.filter { $0.linkedEntityID.map(ids.contains) ?? false }
    }

    /// Déplacement de l'événement principal : propose le recalcul des rappels relatifs.
    static func moveEvent(of trainingCase: TrainingCase, to newDate: Date, recomputeReminders: Bool, context: ModelContext) {
        let tz = context.profile.timeZone
        let oldDate = trainingCase.eventDate
        ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: "date déplacée",
                           from: oldDate?.formatted(date: .abbreviated, time: .omitted), to: newDate.formatted(date: .abbreviated, time: .omitted))
        trainingCase.eventDate = newDate
        trainingCase.updatedAt = Date()
        if let oldDate {
            let oldDay = DayDate(date: oldDate, timeZone: tz)
            let newDay = DayDate(date: newDate, timeZone: tz)
            if let event = (trainingCase.events ?? []).first(where: { DayDate(date: $0.startDate, timeZone: tz) == oldDay }) {
                let delta = newDate.timeIntervalSince(oldDate)
                event.startDate = event.startDate.addingTimeInterval(delta)
                event.endDate = event.endDate?.addingTimeInterval(delta)
            }
            if recomputeReminders {
                let planner = ReminderPlanner(timeZone: tz)
                for r in reminders(for: trainingCase, context: context) where r.isRelative && r.status != .done && r.status != .disabled {
                    r.triggerDate = planner.recompute(oldTrigger: r.triggerDate, oldReference: oldDay, newReference: newDay)
                    r.referenceDate = newDate
                    r.notificationIdentifier = UUID().uuidString
                    r.status = .scheduled
                }
            }
        }
        try? context.save()
        Task { await NotificationService.shared.resync() }
    }
}
