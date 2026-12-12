import SwiftUI
import SwiftData
import SectorOneCore

/// Validation de l'analyse (§8 étapes 14-16, §10) : l'utilisateur valide
/// tous les dossiers d'un coup ou modifie chacun séparément. Les actions
/// dictées sont distinguées des suggestions (décochées par défaut).
struct AnalysisReviewView: View {
    let memo: Memo
    @State var draft: ReviewDraft
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder)
    private var categories: [TrainingCategory]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @State private var resultMessage: String?

    var body: some View {
        List {
            Section {
                TextField("Titre du mémo", text: $draft.memoTitle)
                    .font(.headline)
                if let info = draft.informationDate {
                    Label("Information reçue le \(info.frenchShort)", systemImage: "clock.arrow.circlepath")
                        .font(.footnote).foregroundStyle(DS.Palette.textSecondary)
                }
                if let engine = memo.analysisEngine {
                    Label("Proposition : \(engine)", systemImage: "cpu").font(.footnote).foregroundStyle(DS.Palette.textSecondary)
                }
                Text("Rien n'est créé avant votre validation. Les suggestions (✦) sont décochées par défaut.")
                    .font(.footnote).foregroundStyle(DS.Palette.textSecondary)
            }
            ForEach(Array(draft.entries.enumerated()), id: \.element.id) { index, entry in
                EntryEditor(index: index + 1, entry: entry, categories: categories,
                            candidateCases: cases.filter { entry.item.possibleExistingCaseIDs.contains($0.id.uuidString) })
            }
        }
        .navigationTitle("Validation")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Plus tard") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Valider (\(draft.includedCount))") { commit() }
                    .fontWeight(.semibold)
                    .disabled(draft.includedCount == 0)
            }
        }
        .alert("Création terminée", isPresented: Binding(get: { resultMessage != nil }, set: { if !$0 { resultMessage = nil; dismiss() } })) {
            Button("OK") { resultMessage = nil; dismiss() }
        } message: { Text(resultMessage ?? "") }
    }

    private func commit() {
        Task { _ = await NotificationService.shared.requestAuthorization() }
        let s = CaseFactory.commit(draft, memo: memo, context: context)
        Haptics.success()
        var parts: [String] = []
        if s.createdCases > 0 { parts.append("\(s.createdCases) dossier(s) créé(s)") }
        if s.updatedCases > 0 { parts.append("\(s.updatedCases) mis à jour") }
        if s.tasks > 0 { parts.append("\(s.tasks) tâche(s)") }
        if s.events > 0 { parts.append("\(s.events) événement(s)") }
        if s.reminders > 0 { parts.append("\(s.reminders) rappel(s)") }
        resultMessage = parts.joined(separator: ", ")
    }
}

private struct EntryEditor: View {
    let index: Int
    @Bindable var entry: ReviewDraft.Entry
    let categories: [TrainingCategory]
    let candidateCases: [TrainingCase]

    var body: some View {
        Section {
            Toggle(isOn: $entry.include) {
                Text("Sujet \(index)").font(.caption.weight(.semibold)).foregroundStyle(DS.Palette.textSecondary)
            }
            if entry.include {
                TextField("Titre", text: $entry.item.title, axis: .vertical).font(.headline)
                Picker("Catégorie", selection: $entry.item.category) {
                    ForEach(categories) { c in Label(c.name, systemImage: c.icon).tag(c.code) }
                }
                if let sub = entry.item.subcategory { LabeledContent("Sous-catégorie", value: sub) }
                Picker("Statut", selection: $entry.item.status) {
                    ForEach(CaseStatus.allCases, id: \.self) { Text($0.label).tag($0) }
                }
                Picker("Priorité", selection: $entry.item.priority) {
                    ForEach(Priority.allCases, id: \.self) { Text($0.label).tag($0) }
                }
                if !entry.item.people.isEmpty {
                    LabeledContent("Personnes", value: entry.item.people.joined(separator: ", "))
                }
                if !entry.item.eventDates.isEmpty {
                    LabeledContent("Date(s)", value: entry.item.eventDates.map(\.frenchShort).joined(separator: ", ") + (entry.item.eventTime.map { " à \($0)" } ?? ""))
                }
                if let deadline = entry.item.deadline {
                    LabeledContent("Échéance", value: deadline.frenchShort)
                }
                if let p = entry.item.progress {
                    ProgressBarView(completed: p.completed, total: p.total)
                }
                if let fu = entry.item.followUp {
                    LabeledContent("Relance", value: [fu.recipient, fu.followUpDate.map { "le \($0.frenchShort)" }].compactMap { $0 }.joined(separator: " · "))
                }

                if !entry.item.tasks.isEmpty {
                    ForEach(entry.item.tasks) { task in
                        Toggle(isOn: Binding(
                            get: { entry.selectedTaskIDs.contains(task.id) },
                            set: { on in if on { entry.selectedTaskIDs.insert(task.id) } else { entry.selectedTaskIDs.remove(task.id) } })) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(task.title).font(.subheadline)
                                HStack {
                                    OriginBadge(origin: task.origin)
                                    if let due = task.dueDate { Text("Échéance \(due.frenchShort)").font(.caption2).foregroundStyle(DS.Palette.textSecondary) }
                                }
                            }
                        }
                    }
                }
                ForEach(entry.item.reminders) { reminder in
                    Toggle(isOn: Binding(
                        get: { entry.selectedReminderIDs.contains(reminder.id) },
                        set: { on in if on { entry.selectedReminderIDs.insert(reminder.id) } else { entry.selectedReminderIDs.remove(reminder.id) } })) {
                        Label(describe(reminder), systemImage: reminder.type == .followUp ? "arrowshape.turn.up.right" : "bell")
                            .font(.subheadline)
                    }
                }
                if !entry.item.ambiguities.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(entry.item.ambiguities, id: \.self) { a in
                            Label(a, systemImage: "questionmark.circle").font(.footnote).foregroundStyle(DS.Palette.soon)
                        }
                    }
                }
                if !candidateCases.isEmpty {
                    Picker("Rattacher à", selection: $entry.targetCaseID) {
                        Text("Nouveau dossier").tag(UUID?.none)
                        ForEach(candidateCases) { c in Text("Mettre à jour : \(c.title)").tag(UUID?.some(c.id)) }
                    }
                    if entry.targetCaseID != nil {
                        Toggle("Mettre à jour le statut du dossier", isOn: $entry.updateStatus)
                        Text("L'historique du dossier est conservé ; aucune fusion automatique.")
                            .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                    }
                }
                DisclosureGroup("Extrait source") {
                    Text(entry.item.sourceExcerpt).font(.footnote).foregroundStyle(DS.Palette.textSecondary)
                }
            }
        } header: {
            if entry.include { CategoryChip(category: categories.first { $0.code == entry.item.category }) }
        }
    }

    private func describe(_ r: AnalysisReminder) -> String {
        switch r.type {
        case .relative:
            let ref = r.referenceDate.map { " (réf. \($0.frenchShort))" } ?? ""
            if let h = r.offsetHours { return "Rappel \(abs(h)) h avant\(ref)" }
            let d = r.offsetDays ?? 0
            let base = d == 0 ? "Rappel le jour même" : "Rappel J\(d)"
            let computed = r.referenceDate.map { " → \($0.adding(days: d).frenchShort)" } ?? ""
            return base + ref + computed + (r.time.map { " à \($0)" } ?? "")
        case .absolute:
            return "Rappel le \(r.date?.frenchShort ?? "?")" + (r.time.map { " à \($0)" } ?? " (heure par défaut)")
        case .followUp:
            return "Relance le \(r.date?.frenchShort ?? "?") si pas de réponse"
        }
    }
}
