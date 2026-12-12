import SwiftUI
import SwiftData
import SectorOneCore

/// Tableau de bord (§7) : comprendre en un coup d'œil ce qu'il faut faire.
/// Le « résumé » est calculé de façon déterministe à partir des données
/// enregistrées — il ne s'agit pas d'un texte généré par une IA.
struct DashboardView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.modelContext) private var context
    @Query private var profiles: [UserProfile]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(sort: \TaskItem.dueDate) private var tasks: [TaskItem]
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]
    @Query(sort: \AgendaEvent.startDate) private var events: [AgendaEvent]
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder)
    private var categories: [TrainingCategory]
    @Query(sort: \NoteItem.updatedAt, order: .reverse) private var notes: [NoteItem]

    @AppStorage("dash.showUpcoming") private var showUpcoming = true
    @AppStorage("dash.showWaiting") private var showWaiting = true
    @AppStorage("dash.showCategories") private var showCategories = true
    @AppStorage("dash.showRecent") private var showRecent = true
    @State private var showCustomize = false

    private let now = Date()
    private var profile: UserProfile? { profiles.first }
    private var openTasks: [TaskItem] { tasks.filter { $0.status.isOpen } }
    private var overdueTasks: [TaskItem] { openTasks.filter(\.isOverdue) }
    private var todayTasks: [TaskItem] { openTasks.filter { $0.dueDate.map { Calendar.current.isDateInToday($0) } ?? false && !$0.isOverdue } }
    private var openCases: [TrainingCase] { cases.filter { $0.status.isOpen && !$0.isInformation } }
    private var waitingCases: [TrainingCase] { openCases.filter { $0.status.isWaiting } }
    private var urgentCases: [TrainingCase] { openCases.filter { $0.priority <= .high || $0.isOverdue || $0.status == .blocked } }
    private var memosToProcess: [Memo] { memos.filter { $0.processingStatus.needsAttention } }

    /// Priorités du jour : retard d'abord, puis priorité, puis échéance.
    private var priorities: [TaskItem] {
        openTasks.filter { $0.isOverdue || ($0.dueDate.map { $0 < now.addingTimeInterval(86_400 * 2) } ?? false) || $0.priority <= .high }
            .sorted { a, b in
                if a.isOverdue != b.isOverdue { return a.isOverdue }
                if a.priority != b.priority { return a.priority < b.priority }
                return (a.dueDate ?? .distantFuture) < (b.dueDate ?? .distantFuture)
            }
    }

    private struct Upcoming: Identifiable {
        let id: UUID
        let title: String
        let date: Date
        let icon: String
        let color: Color
        let caseRef: TrainingCase?
    }

    private var upcoming: [Upcoming] {
        let horizon = now.addingTimeInterval(OverdueCalculator.Horizon.next30d.interval)
        var items: [Upcoming] = []
        for e in events where !e.isCancelled && e.startDate >= Calendar.current.startOfDay(for: now) && e.startDate <= horizon {
            items.append(Upcoming(id: e.id, title: e.title, date: e.startDate, icon: "calendar", color: e.category?.color ?? DS.Palette.scheduled, caseRef: e.trainingCase))
        }
        for t in openTasks where t.dueDate.map { $0 >= now && $0 <= horizon } ?? false {
            items.append(Upcoming(id: t.id, title: t.title, date: t.dueDate!, icon: "checklist", color: t.effectiveCategory?.color ?? DS.Palette.accent, caseRef: t.trainingCase))
        }
        return items.sorted { $0.date < $1.date }
    }

    private var summaryText: String {
        var parts: [String] = []
        if !overdueTasks.isEmpty { parts.append("\(overdueTasks.count) tâche\(overdueTasks.count > 1 ? "s" : "") en retard") }
        if !todayTasks.isEmpty { parts.append("\(todayTasks.count) pour aujourd'hui") }
        if !waitingCases.isEmpty { parts.append("\(waitingCases.count) demande\(waitingCases.count > 1 ? "s" : "") en attente de réponse") }
        if !memosToProcess.isEmpty { parts.append("\(memosToProcess.count) mémo\(memosToProcess.count > 1 ? "s" : "") à traiter") }
        let todayEvents = events.filter { !$0.isCancelled && Calendar.current.isDateInToday($0.startDate) }.count
        if todayEvents > 0 { parts.append("\(todayEvents) événement\(todayEvents > 1 ? "s" : "") aujourd'hui") }
        return parts.isEmpty ? "Rien d'urgent. Tout est sous contrôle." : parts.joined(separator: " · ")
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.xl) {
                header
                quickActions
                metrics
                prioritiesSection
                if showUpcoming { upcomingSection }
                if showWaiting && !waitingCases.isEmpty { waitingSection }
                if !memosToProcess.isEmpty { memosSection }
                if showCategories { categoriesSection }
                if showRecent { recentSection }
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 1000)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle("Accueil")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Rechercher", systemImage: "magnifyingglass") { appState.showSearch = true }
                    Button("Personnaliser le tableau de bord", systemImage: "slider.horizontal.3") { showCustomize = true }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .sheet(isPresented: Binding(get: { appState.showSearch }, set: { appState.showSearch = $0 })) {
            NavigationStack { SearchView() }
        }
        .sheet(isPresented: $showCustomize) {
            NavigationStack {
                Form {
                    Toggle("Prochaines échéances", isOn: $showUpcoming)
                    Toggle("En attente de réponse", isOn: $showWaiting)
                    Toggle("Accès rapides aux catégories", isOn: $showCategories)
                    Toggle("Activité récente", isOn: $showRecent)
                }
                .navigationTitle("Personnaliser")
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("OK") { showCustomize = false } } }
            }
            .presentationDetents([.medium])
        }
    }

    // MARK: - Sections

    private var header: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            Text(now.longFrench.capitalized)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(DS.Palette.textSecondary)
            Text("Bonjour \(profile?.greetingName ?? "Captain")")
                .font(DS.Typography.largeTitle)
                .foregroundStyle(DS.Palette.textPrimary)
            Text("\(profile?.fullName ?? "") · \(profile?.aircraftSector ?? "")")
                .font(.footnote)
                .foregroundStyle(DS.Palette.textSecondary)
            HStack(alignment: .top, spacing: DS.Spacing.m) {
                Image(systemName: "scope").foregroundStyle(DS.Palette.cyan)
                Text(summaryText).font(.callout).foregroundStyle(DS.Palette.textPrimary)
                Spacer(minLength: 0)
            }
            .card(padding: DS.Spacing.m)
            .accessibilityLabel("Résumé : \(summaryText)")
        }
    }

    private var quickActions: some View {
        HStack(spacing: DS.Spacing.m) {
            MicButton(size: 64) { appState.startRecording() }
            VStack(alignment: .leading, spacing: 2) {
                Text("Nouveau mémo").font(.headline).foregroundStyle(DS.Palette.textPrimary)
                Text("Parlez librement, plusieurs sujets possibles").font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer()
            Button { appState.showNewNote = true } label: { Image(systemName: "square.and.pencil").font(.title3) }
                .buttonStyle(.bordered).accessibilityLabel("Nouvelle note écrite")
            Button { appState.showNewTask = true } label: { Image(systemName: "checklist").font(.title3) }
                .buttonStyle(.bordered).accessibilityLabel("Nouvelle tâche")
        }
        .card()
    }

    private var metrics: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: DS.Spacing.m)], spacing: DS.Spacing.m) {
            NavigationLink { TasksView(initialFilter: .overdue) } label: {
                StatTile(value: "\(overdueTasks.count)", label: "Tâches en retard", icon: "clock.badge.exclamationmark", color: DS.Palette.urgent)
            }
            NavigationLink { TasksView(initialFilter: .today) } label: {
                StatTile(value: "\(todayTasks.count)", label: "Tâches du jour", icon: "sun.max", color: DS.Palette.soon)
            }
            NavigationLink { CasesListView(filter: .waiting) } label: {
                StatTile(value: "\(waitingCases.count)", label: "En attente de réponse", icon: "hourglass", color: DS.Palette.waiting)
            }
            NavigationLink { CasesListView(filter: .all) } label: {
                StatTile(value: "\(openCases.count)", label: "Dossiers actifs", icon: "folder", color: DS.Palette.accent)
            }
        }
        .buttonStyle(.plain)
    }

    private var prioritiesSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Priorités du jour", icon: "flag")
            if priorities.isEmpty && urgentCases.isEmpty {
                Text("Aucune action prioritaire.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary).card()
            } else {
                VStack(spacing: 0) {
                    ForEach(priorities.prefix(6)) { task in
                        TaskRow(task: task)
                            .padding(.vertical, DS.Spacing.s)
                        Divider()
                    }
                    ForEach(urgentCases.prefix(3)) { c in
                        NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) }
                            .buttonStyle(.plain)
                            .padding(.vertical, DS.Spacing.s)
                    }
                }
                .card()
            }
        }
    }

    private var upcomingSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Prochaines échéances", icon: "calendar.badge.clock")
            if upcoming.isEmpty {
                Text("Aucune échéance dans les 30 prochains jours.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary).card()
            } else {
                VStack(alignment: .leading, spacing: DS.Spacing.m) {
                    ForEach(OverdueCalculator.Horizon.allCases, id: \.self) { horizon in
                        let group = upcoming.filter { OverdueCalculator.horizon(for: $0.date, now: now) == horizon || (horizon == .next24h && $0.date < now) }
                        if !group.isEmpty {
                            Text("Sous \(horizon.rawValue)").font(.caption.weight(.semibold)).foregroundStyle(DS.Palette.textSecondary)
                            ForEach(group.prefix(5)) { u in
                                HStack(spacing: DS.Spacing.m) {
                                    Image(systemName: u.icon).foregroundStyle(u.color).frame(width: 22)
                                    VStack(alignment: .leading) {
                                        Text(u.title).font(.subheadline).foregroundStyle(DS.Palette.textPrimary).lineLimit(1)
                                        Text(u.date.dayTimeFrench).font(.caption).foregroundStyle(DS.Palette.textSecondary)
                                    }
                                    Spacer()
                                }
                            }
                        }
                    }
                }
                .card()
            }
        }
    }

    private var waitingSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("En attente de réponse", icon: "hourglass")
            VStack(spacing: DS.Spacing.s) {
                ForEach(waitingCases.prefix(5)) { c in
                    NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) }.buttonStyle(.plain)
                }
            }
            .card()
        }
    }

    private var memosSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Mémos à traiter", icon: "tray.full", trailing: AnyView(
                NavigationLink("Tout voir") { InboxView() }.font(.footnote)))
            VStack(spacing: DS.Spacing.s) {
                ForEach(memosToProcess.prefix(3)) { memo in
                    NavigationLink { MemoDetailView(memo: memo) } label: { MemoRow(memo: memo) }.buttonStyle(.plain)
                }
            }
            .card()
        }
    }

    private var categoriesSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Catégories", icon: "square.grid.3x3")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: DS.Spacing.m)], spacing: DS.Spacing.m) {
                ForEach(categories) { category in
                    NavigationLink { CasesListView(filter: .category(category.code)) } label: {
                        CategoryTile(category: category)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private var recentSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Activité récente", icon: "clock.arrow.circlepath")
            VStack(alignment: .leading, spacing: DS.Spacing.s) {
                let recentCases = cases.prefix(3)
                let recentMemos = memos.prefix(2)
                let recentNotes = notes.prefix(2)
                if recentCases.isEmpty && recentMemos.isEmpty && recentNotes.isEmpty {
                    Text("Aucune activité pour le moment.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
                }
                ForEach(recentCases) { c in
                    NavigationLink { CaseDetailView(trainingCase: c) } label: {
                        Label { Text(c.title).lineLimit(1) } icon: { Image(systemName: "folder").foregroundStyle(c.category?.color ?? DS.Palette.accent) }
                    }.buttonStyle(.plain)
                }
                ForEach(recentMemos) { m in
                    NavigationLink { MemoDetailView(memo: m) } label: {
                        Label { Text(m.displayTitle).lineLimit(1) } icon: { Image(systemName: "waveform").foregroundStyle(DS.Palette.cyan) }
                    }.buttonStyle(.plain)
                }
                ForEach(recentNotes) { n in
                    NavigationLink { NoteEditorView(note: n) } label: {
                        Label { Text(n.displayTitle).lineLimit(1) } icon: { Image(systemName: "note.text").foregroundStyle(DS.Palette.training) }
                    }.buttonStyle(.plain)
                }
            }
            .font(.subheadline)
            .foregroundStyle(DS.Palette.textPrimary)
            .card()
        }
    }
}

struct CategoryTile: View {
    let category: TrainingCategory

    var body: some View {
        let open = category.openCases
        let remaining = open.reduce(0) { $0 + $1.openTaskCount } + (category.tasks ?? []).filter { $0.status.isOpen && $0.trainingCase == nil }.count
        let urgent = open.contains { $0.priority <= .high || $0.isOverdue }
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            HStack {
                Image(systemName: category.icon)
                    .font(.headline)
                    .foregroundStyle(category.color)
                    .frame(width: 32, height: 32)
                    .background(category.color.opacity(0.14), in: RoundedRectangle(cornerRadius: DS.Radius.s))
                Spacer()
                if urgent {
                    Image(systemName: "exclamationmark.circle.fill").foregroundStyle(DS.Palette.urgent)
                        .accessibilityLabel("Contient des éléments urgents")
                }
            }
            Text(category.name).font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).lineLimit(2)
            Text("\(open.count) dossier\(open.count > 1 ? "s" : "") · \(remaining) action\(remaining > 1 ? "s" : "")")
                .font(.caption).foregroundStyle(DS.Palette.textSecondary)
        }
        .card(padding: DS.Spacing.m)
        .accessibilityElement(children: .combine)
    }
}
