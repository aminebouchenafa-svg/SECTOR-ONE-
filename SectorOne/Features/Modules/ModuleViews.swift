import SwiftUI
import SwiftData
import Charts
import SectorOneCore

// Modules accessibles depuis la navigation du Command Center.
// Tous s'appuient exclusivement sur les données enregistrées.

// MARK: - Morning Briefing (version Phase 1 : généré à l'ouverture, déterministe)

struct BriefingView: View {
    @Query private var profiles: [UserProfile]
    @Query(sort: \TaskItem.dueDate) private var tasks: [TaskItem]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(sort: \AgendaEvent.startDate) private var events: [AgendaEvent]
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]

    private let now = Date()

    var body: some View {
        let cal = Calendar.current
        let open = tasks.filter { $0.status.isOpen && !$0.isArchived }
        let overdue = open.filter(\.isOverdue)
        let today = open.filter { $0.dueDate.map { cal.isDateInToday($0) } ?? false }
        let openCases = cases.filter { $0.status.isOpen && !$0.isInformation }
        let swaps = openCases.filter { $0.category?.code == CategoryCode.simulator && $0.subcategoryName == "Permutation" }
        let lcToCollect = openCases.filter { $0.category?.code == CategoryCode.lineChecks }
        let blocked = openCases.filter { $0.status == .blocked }
        let waiting = openCases.filter { $0.status.isWaiting }
        let newMemos = memos.filter { $0.processingStatus.needsAttention }
        let todayEvents = events.filter { !$0.isCancelled && cal.isDateInToday($0.startDate) }
        let soonEvents = events.filter { !$0.isCancelled && $0.startDate > now && $0.startDate < now.addingTimeInterval(7 * 86_400) }

        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                HStack(spacing: DS.Spacing.l) {
                    SectorOneLogo(size: 64)
                    VStack(alignment: .leading) {
                        Text("Bonjour \(profiles.first?.greetingName ?? "Captain").").font(DS.Typography.largeTitle).foregroundStyle(DS.Palette.textPrimary)
                        Text(now.longFrench.capitalized).foregroundStyle(DS.Palette.textSecondary)
                    }
                }
                VStack(alignment: .leading, spacing: DS.Spacing.s) {
                    SectionHeader("Vos priorités aujourd'hui", icon: "sunrise")
                    line(swaps.count, "permutation(s) simulateur en cours", "arrow.left.arrow.right")
                    line(lcToCollect.count, "dossier(s) Line Check ouvert(s)", "checkmark.seal")
                    line(waiting.count, "demande(s) en attente de réponse", "hourglass")
                    line(today.count, "tâche(s) prévue(s) aujourd'hui", "sun.max")
                    line(overdue.count, "tâche(s) en retard", "clock.badge.exclamationmark")
                    line(blocked.count, "dossier(s) bloqué(s)", "nosign")
                    line(newMemos.count, "mémo(s) à traiter", "tray.full")
                    if [swaps.count, lcToCollect.count, waiting.count, today.count, overdue.count, blocked.count, newMemos.count].allSatisfy({ $0 == 0 }) {
                        Text("Rien d'urgent n'est enregistré.").foregroundStyle(DS.Palette.textSecondary)
                    }
                }
                .card()
                VStack(alignment: .leading, spacing: DS.Spacing.s) {
                    SectionHeader("Événements du jour", icon: "calendar")
                    if todayEvents.isEmpty { Text("Aucun.").foregroundStyle(DS.Palette.textSecondary) }
                    ForEach(todayEvents) { EventRow(event: $0, conflict: false) }
                }
                .card()
                VStack(alignment: .leading, spacing: DS.Spacing.s) {
                    SectionHeader("Cette semaine", icon: "calendar.badge.clock")
                    if soonEvents.isEmpty { Text("Aucun événement à 7 jours.").foregroundStyle(DS.Palette.textSecondary) }
                    ForEach(soonEvents.prefix(8)) { EventRow(event: $0, conflict: false, showDate: true) }
                }
                .card()
                Text("Ce briefing est calculé uniquement à partir des informations enregistrées dans l'application.")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 820)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle("Morning Briefing")
    }

    @ViewBuilder
    private func line(_ n: Int, _ text: String, _ icon: String) -> some View {
        if n > 0 {
            Label { Text("\(n) \(text)").foregroundStyle(DS.Palette.textPrimary) } icon: { Image(systemName: icon).foregroundStyle(DS.Palette.accent) }
                .font(.body)
        }
    }
}

// MARK: - Personnel

struct PeopleListView: View {
    @Query(sort: \Person.lastName) private var people: [Person]
    @Environment(\.modelContext) private var context
    @State private var search = ""
    @State private var showNew = false

    private var filtered: [Person] {
        people.filter { search.isEmpty || TextNormalizer.fuzzyContains($0.displayName + " " + $0.role + " " + $0.tags.joined(separator: " "), query: search) }
    }

    var body: some View {
        List {
            if filtered.isEmpty {
                EmptyStateView(icon: "person.2", title: "Aucune fiche", message: "Les personnes citées dans vos mémos validés apparaissent ici.",
                               actionTitle: "Nouvelle fiche") { showNew = true }
                    .listRowBackground(Color.clear)
            }
            ForEach(filtered) { p in
                NavigationLink { PersonDetailView(person: p) } label: {
                    HStack {
                        Image(systemName: "person.crop.circle").font(.title2).foregroundStyle(DS.Palette.accent)
                        VStack(alignment: .leading) {
                            Text(p.displayName).font(.subheadline.weight(.semibold))
                            Text("\((p.cases ?? []).filter { $0.status.isOpen }.count) dossier(s) ouvert(s)\(p.role.isEmpty ? "" : " · \(p.role)")")
                                .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                        }
                    }
                }
            }
        }
        .searchable(text: $search, prompt: "Rechercher une personne")
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Personnel")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNew = true } label: { Image(systemName: "person.badge.plus") }.accessibilityLabel("Nouvelle fiche")
            }
        }
        .sheet(isPresented: $showNew) {
            NavigationStack { PersonEditorView(person: nil) }
        }
    }
}

struct PersonDetailView: View {
    @Bindable var person: Person
    @State private var showEdit = false

    var body: some View {
        List {
            Section {
                LabeledContent("Grade", value: person.rank.isEmpty ? "—" : person.rank)
                LabeledContent("Fonction", value: person.role.isEmpty ? "—" : person.role)
                LabeledContent("Type avion", value: person.aircraftType)
                if let m = person.employeeNumber, !m.isEmpty { LabeledContent("Matricule", value: m) }
                if !person.tags.isEmpty { LabeledContent("Étiquettes", value: person.tags.joined(separator: ", ")) }
                if !person.notes.isEmpty { Text(person.notes).font(.subheadline) }
            }
            Section("Dossiers (\((person.cases ?? []).count))") {
                ForEach((person.cases ?? []).sorted { $0.updatedAt > $1.updatedAt }) { c in
                    NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle(person.displayName)
        .toolbar { ToolbarItem(placement: .primaryAction) { Button("Modifier") { showEdit = true } } }
        .sheet(isPresented: $showEdit) { NavigationStack { PersonEditorView(person: person) } }
    }
}

/// Correction des noms mal reconnus, étiquettes (ex. « Candidat TRI »). Pas de données médicales.
struct PersonEditorView: View {
    let person: Person?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var rank = ""
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var role = ""
    @State private var employeeNumber = ""
    @State private var tags = ""
    @State private var notes = ""

    var body: some View {
        Form {
            Section {
                TextField("Grade (Cdt, OPL…)", text: $rank)
                TextField("Prénom", text: $firstName)
                TextField("Nom", text: $lastName)
                TextField("Fonction (TRI, TRE…)", text: $role)
                TextField("Matricule (facultatif)", text: $employeeNumber)
            }
            Section {
                TextField("Étiquettes, séparées par des virgules", text: $tags)
                TextField("Notes professionnelles", text: $notes, axis: .vertical).lineLimit(2...6)
            } footer: {
                Text("Ne saisissez aucune donnée médicale ni personnelle inutile.")
            }
            if let person {
                Section {
                    Button("Supprimer la fiche", role: .destructive) { context.delete(person); try? context.save(); dismiss() }
                } footer: { Text("Les dossiers liés sont conservés.") }
            }
        }
        .navigationTitle(person == nil ? "Nouvelle fiche" : "Modifier")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer", action: save).disabled(lastName.isEmpty) }
        }
        .onAppear {
            guard let p = person else { return }
            rank = p.rank; firstName = p.firstName; lastName = p.lastName; role = p.role
            employeeNumber = p.employeeNumber ?? ""; tags = p.tags.joined(separator: ", "); notes = p.notes
        }
    }

    private func save() {
        let p = person ?? Person(rank: rank, lastName: lastName)
        if person == nil { context.insert(p) }
        if let old = person, old.lastName != lastName {
            ActivityLogger.log(context, entityID: p.id, type: "person", action: "correction du nom", from: old.lastName, to: lastName)
        }
        p.rank = rank; p.firstName = firstName; p.lastName = lastName; p.role = role
        p.employeeNumber = employeeNumber.isEmpty ? nil : employeeNumber
        p.tags = tags.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        p.notes = notes
        try? context.save()
        dismiss()
    }
}

// MARK: - Rapports (première version)

struct ReportsView: View {
    enum Period: String, CaseIterable { case week = "Semaine", month = "Mois", quarter = "Trimestre", year = "Année" }
    @Query private var cases: [TrainingCase]
    @Query private var tasks: [TaskItem]
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]
    @State private var period: Period = .month

    private var start: Date {
        let cal = Calendar.current
        switch period {
        case .week: return cal.dateInterval(of: .weekOfYear, for: Date())?.start ?? Date()
        case .month: return cal.dateInterval(of: .month, for: Date())?.start ?? Date()
        case .quarter: return cal.date(byAdding: .month, value: -3, to: Date()) ?? Date()
        case .year: return cal.dateInterval(of: .year, for: Date())?.start ?? Date()
        }
    }

    var body: some View {
        let created = cases.filter { $0.createdAt >= start }
        let closed = cases.filter { ($0.closedAt ?? .distantPast) >= start }
        let doneTasks = tasks.filter { ($0.completedAt ?? .distantPast) >= start }
        let overdue = tasks.filter(\.isOverdue)
        let waiting = cases.filter { $0.status.isOpen && $0.status.isWaiting }
        let byCategory = categories.map { LabeledCount(id: $0.name, value: created.filter { c in c.category?.id == $0.id }.count) }
            .filter { $0.value > 0 }.sorted { $0.value > $1.value }

        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                Picker("Période", selection: $period) { ForEach(Period.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                    .pickerStyle(.segmented)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: DS.Spacing.m)], spacing: DS.Spacing.m) {
                    StatTile(value: "\(created.count)", label: "Dossiers créés", icon: "folder.badge.plus", color: DS.Palette.accent)
                    StatTile(value: "\(closed.count)", label: "Dossiers clôturés", icon: "checkmark.circle", color: DS.Palette.done)
                    StatTile(value: "\(doneTasks.count)", label: "Tâches effectuées", icon: "checklist.checked", color: DS.Palette.done)
                    StatTile(value: "\(overdue.count)", label: "Tâches en retard", icon: "clock.badge.exclamationmark", color: DS.Palette.urgent)
                    StatTile(value: "\(waiting.count)", label: "Demandes en attente", icon: "hourglass", color: DS.Palette.waiting)
                }
                VStack(alignment: .leading, spacing: DS.Spacing.m) {
                    SectionHeader("Dossiers créés par catégorie", icon: "chart.bar.xaxis")
                    if byCategory.isEmpty {
                        Text("Aucun dossier créé sur la période.").foregroundStyle(DS.Palette.textSecondary)
                    } else {
                        Chart(byCategory) { item in
                            BarMark(x: .value("Dossiers", item.value), y: .value("Catégorie", item.id), height: .fixed(14))
                                .foregroundStyle(DS.Palette.chartSeries)
                                .clipShape(UnevenRoundedRectangle(bottomTrailingRadius: 4, topTrailingRadius: 4))
                                .annotation(position: .trailing) { Text("\(item.value)").font(.caption.weight(.semibold)).monospacedDigit() }
                        }
                        .chartXAxis(.hidden)
                        .frame(height: CGFloat(byCategory.count) * 28 + 10)
                    }
                }
                .card()
                Text("Ces statistiques reflètent uniquement les informations enregistrées dans l'application, pas l'activité officielle de la compagnie.")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 900)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle("Rapports")
    }
}

// MARK: - Assistant IA (Phase 3)

/// L'assistant conversationnel est prévu en Phase 3. Cet écran le dit clairement
/// et propose ce qui existe déjà, sans simuler de réponse.
struct AssistantView: View {
    @Environment(AppState.self) private var appState
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query private var tasks: [TaskItem]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                HStack(spacing: DS.Spacing.m) {
                    ThemedIcon(symbol: "sparkles", color: DS.Palette.accent, size: 30)
                    VStack(alignment: .leading) {
                        Text("Assistant IA").font(DS.Typography.title).foregroundStyle(DS.Palette.textPrimary)
                        Text("Disponible en Phase 3").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
                    }
                }
                .card()
                InfoBanner(icon: "info.circle", text: "Les questions en langage naturel sur vos données (« Quelles permutations sont en attente ? ») arriveront en Phase 3, avec des réponses sourcées. En attendant : la recherche globale et les suggestions calculées localement ci-dessous.", color: DS.Palette.accent)
                VStack(alignment: .leading, spacing: DS.Spacing.s) {
                    SectionHeader("Suggestions (règles locales)", icon: "lightbulb")
                    let s = LocalSuggestions.make(memos: memos, cases: cases, tasks: tasks.filter { $0.status.isOpen })
                    if s.isEmpty { Text("Aucune suggestion.").foregroundStyle(DS.Palette.textSecondary) }
                    ForEach(s, id: \.self) { Label($0, systemImage: "lightbulb").font(.subheadline) }
                }
                .card()
                Button { appState.showSearch = true } label: {
                    Label("Ouvrir la recherche universelle", systemImage: "magnifyingglass").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle("Assistant IA")
    }
}
