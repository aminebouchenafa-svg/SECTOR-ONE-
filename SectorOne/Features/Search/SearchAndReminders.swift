import SwiftUI
import SwiftData
import SectorOneCore

/// Recherche globale locale (§27) : titres, notes, transcriptions, noms,
/// dossiers, tâches, catégories, étiquettes. Insensible aux accents,
/// tolérante aux petites fautes. Fonctionne hors connexion.
struct SearchView: View {
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(sort: \TaskItem.updatedAt, order: .reverse) private var tasks: [TaskItem]
    @Query(sort: \NoteItem.updatedAt, order: .reverse) private var notes: [NoteItem]
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]
    @Query(sort: \AgendaEvent.startDate, order: .reverse) private var events: [AgendaEvent]
    @Query private var people: [Person]
    @AppStorage("search.history") private var historyRaw = ""
    @State private var query = ""
    @State private var scope: Scope = .all
    @State private var openOnly = false

    enum Scope: String, CaseIterable { case all = "Tout", cases = "Dossiers", tasks = "Tâches", notes = "Notes", memos = "Mémos" }

    private var history: [String] { historyRaw.split(separator: "\n").map(String.init) }

    private func match(_ text: String) -> Bool { TextNormalizer.fuzzyContains(text, query: query) }

    var body: some View {
        List {
            if query.trimmingCharacters(in: .whitespaces).count < 2 {
                if !history.isEmpty {
                    Section("Recherches récentes") {
                        ForEach(history, id: \.self) { h in Button(h) { query = h } }
                        Button("Effacer l'historique", role: .destructive) { historyRaw = "" }
                    }
                }
                Section("Suggestions") {
                    ForEach(people.prefix(6)) { p in Button(p.displayName) { query = p.lastName } }
                    ForEach(["Permutation", "Line Check", "CRM", "Requalification"], id: \.self) { s in Button(s) { query = s } }
                }
            } else {
                Toggle("Éléments ouverts uniquement", isOn: $openOnly)
                let foundCases = (scope == .all || scope == .cases) ? cases.filter { c in
                    (!openOnly || c.status.isOpen) &&
                    match(([c.title, c.caseDescription, c.subcategoryName ?? "", c.category?.name ?? "", c.status.label] + c.peopleNames + c.tags).joined(separator: " "))
                } : []
                let foundTasks = (scope == .all || scope == .tasks) ? tasks.filter { t in
                    (!openOnly || t.status.isOpen) && match([t.title, t.taskDescription, t.personName ?? "", t.trainingCase?.title ?? ""].joined(separator: " "))
                } : []
                let foundNotes = (scope == .all || scope == .notes) ? notes.filter { match($0.title + " " + $0.content) } : []
                let foundMemos = (scope == .all || scope == .memos) ? memos.filter { match([$0.title, $0.rawTranscript, $0.correctedTranscript, $0.summary].joined(separator: " ")) } : []
                let foundEvents = scope == .all ? events.filter { match($0.title + " " + $0.location + " " + $0.notes) } : []

                if foundCases.isEmpty && foundTasks.isEmpty && foundNotes.isEmpty && foundMemos.isEmpty && foundEvents.isEmpty {
                    EmptyStateView(icon: "magnifyingglass", title: "Aucun résultat", message: "Essayez un autre terme.")
                }
                if !foundCases.isEmpty {
                    Section("Dossiers (\(foundCases.count))") {
                        ForEach(foundCases) { c in NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) } }
                    }
                }
                if !foundTasks.isEmpty {
                    Section("Tâches (\(foundTasks.count))") { ForEach(foundTasks) { TaskRow(task: $0) } }
                }
                if !foundMemos.isEmpty {
                    Section("Mémos (\(foundMemos.count))") {
                        ForEach(foundMemos) { m in NavigationLink { MemoDetailView(memo: m) } label: { MemoRow(memo: m) } }
                    }
                }
                if !foundNotes.isEmpty {
                    Section("Notes (\(foundNotes.count))") {
                        ForEach(foundNotes) { n in NavigationLink { NoteEditorView(note: n) } label: { Label(n.displayTitle, systemImage: "note.text") } }
                    }
                }
                if !foundEvents.isEmpty {
                    Section("Agenda (\(foundEvents.count))") { ForEach(foundEvents) { EventRow(event: $0, conflict: false, showDate: true) } }
                }
            }
        }
        .searchable(text: $query, prompt: "Nom, dossier, mot-clé…")
        .searchScopes($scope) { ForEach(Scope.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
        .onSubmit(of: .search) { remember(query) }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Recherche")
    }

    private func remember(_ q: String) {
        let trimmed = q.trimmingCharacters(in: .whitespaces)
        guard trimmed.count >= 2 else { return }
        var h = history.filter { $0 != trimmed }
        h.insert(trimmed, at: 0)
        historyRaw = h.prefix(10).joined(separator: "\n")
    }
}

/// Centre des rappels (§16) : vérifier les rappels programmés et leur état.
struct RemindersView: View {
    @Query(sort: \ReminderItem.triggerDate) private var reminders: [ReminderItem]
    @Query(sort: \TrainingCase.followUpNextDate) private var cases: [TrainingCase]
    @State private var systemCount = 0
    @State private var authorization = "…"

    private var followUps: [TrainingCase] { cases.filter { $0.status.isOpen && ($0.followUpRecipient != nil || $0.status.isWaiting) } }

    var body: some View {
        List {
            Section {
                LabeledContent("Notifications système programmées", value: "\(systemCount) / 64")
                LabeledContent("Autorisation", value: authorization)
            } footer: {
                Text("iOS limite à 64 les notifications locales en attente : les rappels au-delà sont programmés automatiquement à l'ouverture de l'application. Les rappels sont délivrés même application fermée, dans la limite des autorisations système.")
            }
            Section("Demandes en attente de réponse") {
                if followUps.isEmpty { Text("Aucune demande en attente.").foregroundStyle(DS.Palette.textSecondary) }
                ForEach(followUps) { c in NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) } }
            }
            Section("À venir") {
                let upcoming = reminders.filter { $0.triggerDate > Date() && ($0.status == .scheduled || $0.status == .pendingSlot) }
                if upcoming.isEmpty { Text("Aucun rappel programmé.").foregroundStyle(DS.Palette.textSecondary) }
                ForEach(upcoming) { r in VStack(alignment: .leading) { Text(r.title).font(.subheadline.weight(.medium)); ReminderRow(reminder: r) } }
            }
            Section("Passés, terminés ou désactivés") {
                ForEach(reminders.filter { !($0.triggerDate > Date() && ($0.status == .scheduled || $0.status == .pendingSlot)) }.reversed().prefix(50)) { r in
                    VStack(alignment: .leading) { Text(r.title).font(.subheadline); ReminderRow(reminder: r) }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Rappels et relances")
        .task {
            await NotificationService.shared.resync()
            systemCount = await NotificationService.shared.pendingSystemCount()
            switch await NotificationService.shared.authorizationStatus() {
            case .authorized, .provisional, .ephemeral: authorization = "Autorisées"
            case .denied: authorization = "Refusées (Réglages iOS)"
            case .notDetermined: authorization = "Non demandées"
            @unknown default: authorization = "Inconnue"
            }
        }
    }
}
