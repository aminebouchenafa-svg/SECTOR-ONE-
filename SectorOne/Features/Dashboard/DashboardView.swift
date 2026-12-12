import SwiftUI
import SwiftData
import Charts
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
    @Query(sort: \ActivityLogEntry.timestamp, order: .reverse) private var activity: [ActivityLogEntry]
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var selectedDay: Date?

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

    private var isRegular: Bool { sizeClass == .regular }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.xl) {
                header
                kpiRow
                if isRegular {
                    HStack(alignment: .top, spacing: DS.Spacing.l) {
                        VStack(alignment: .leading, spacing: DS.Spacing.xl) {
                            domainSection
                            last7DaysSection
                            if showRecent { recentSection }
                        }
                        VStack(alignment: .leading, spacing: DS.Spacing.xl) {
                            prioritiesSection
                            if showWaiting && !waitingCases.isEmpty { waitingSection }
                            if !memosToProcess.isEmpty { memosSection }
                        }
                        VStack(alignment: .leading, spacing: DS.Spacing.xl) {
                            todaySection
                            deadlinesSection
                            alertsSection
                        }
                    }
                    if showCategories { categoriesSection }
                } else {
                    moduleGrid
                    summaryCard
                    prioritiesSection
                    alertsSection
                    if showUpcoming { upcomingSection }
                    if showWaiting && !waitingCases.isEmpty { waitingSection }
                    if !memosToProcess.isEmpty { memosSection }
                    domainSection
                    last7DaysSection
                    if showCategories { categoriesSection }
                    if showRecent { recentSection }
                }
            }
            .padding(DS.Spacing.l)
            .padding(.bottom, isRegular ? 96 : DS.Spacing.l)
            .frame(maxWidth: 1240)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle(isRegular ? "" : "Accueil")
        .toolbar(isRegular ? .hidden : .automatic, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Rechercher", systemImage: "magnifyingglass") { appState.showSearch = true }
                    Button("Personnaliser le tableau de bord", systemImage: "slider.horizontal.3") { showCustomize = true }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .overlay(alignment: .bottom) {
            if isRegular { QuickActionBar().padding(.bottom, DS.Spacing.l) }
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

    // MARK: - En-tête

    @ViewBuilder private var header: some View {
        if isRegular {
            HStack(spacing: DS.Spacing.l) {
                greetingCard
                RunwayHorizon(height: 120)
                    .overlay(alignment: .topTrailing) {
                        Button { showCustomize = true } label: { Image(systemName: "slider.horizontal.3").padding(10) }
                            .foregroundStyle(.white).accessibilityLabel("Personnaliser le tableau de bord")
                    }
            }
        } else {
            VStack(spacing: DS.Spacing.m) {
                phoneHero
                todayCounters
            }
        }
    }

    private var alertCount: Int { overdueTasks.count + waitingCases.count + memosToProcess.count }

    /// En-tête iPhone propre à chaque skin (même contenu, composition différente).
    @ViewBuilder private var phoneHero: some View {
        switch ThemeManager.shared.theme.layout.phoneHeader {
        case .runwayHero:
            ZStack(alignment: .top) {
                RunwayHorizon(height: 150)
                SectorOneLogo(size: 92).padding(.top, DS.Spacing.s)
            }
        case .cinematicBadges:
            HStack(alignment: .center) {
                Epaulette()
                Spacer()
                SectorOneLogo(size: 112)
                Spacer()
                bellButton
            }
            .padding(.vertical, DS.Spacing.m)
        case .hudRadar:
            ZStack {
                ForEach(1...3, id: \.self) { i in
                    Circle().stroke(DS.Palette.cyan.opacity(0.18 + 0.08 * Double(i)), lineWidth: 1)
                        .frame(width: 90 + CGFloat(i) * 34, height: 90 + CGFloat(i) * 34)
                }
                ForEach(0..<24, id: \.self) { i in
                    Rectangle().fill(DS.Palette.cyan.opacity(0.6)).frame(width: 1, height: i % 6 == 0 ? 10 : 5)
                        .offset(y: -96).rotationEffect(.degrees(Double(i) * 15))
                }
                SectorOneLogo(size: 96)
            }
            .frame(maxWidth: .infinity, minHeight: 200)
            .overlay(alignment: .topTrailing) { bellButton }
            .accessibilityElement(children: .contain)
        case .glassBanner:
            VStack(spacing: DS.Spacing.m) {
                HStack {
                    bellButton
                    Spacer()
                    SectorOneLogo(size: 96)
                    Spacer()
                    NavigationLink { SettingsView() } label: {
                        Image(systemName: "person").font(.title3).frame(width: 44, height: 44)
                            .background(.ultraThinMaterial, in: Circle())
                    }
                    .accessibilityLabel("Profil et paramètres")
                }
                if let next = upcoming.first {
                    HStack(spacing: DS.Spacing.m) {
                        ThemedIcon(symbol: "calendar", color: DS.Palette.accent, size: 22)
                        VStack(alignment: .leading) {
                            Text("Prochaine échéance").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                            Text(next.title).font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).lineLimit(1)
                            Text(next.date.dayTimeFrench).font(.caption).foregroundStyle(DS.Palette.textSecondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.right.2").foregroundStyle(DS.Palette.textSecondary)
                    }
                    .card(padding: DS.Spacing.m)
                }
            }
        }
    }

    private var bellButton: some View {
        NavigationLink { RemindersView() } label: {
            Image(systemName: "bell").font(.title3).foregroundStyle(DS.Palette.textPrimary)
                .frame(width: 44, height: 44)
                .background(.ultraThinMaterial, in: Circle())
                .overlay(alignment: .topTrailing) {
                    if alertCount > 0 { Circle().fill(DS.Palette.brandOrange).frame(width: 10, height: 10).offset(x: -6, y: 6) }
                }
        }
        .accessibilityLabel(alertCount > 0 ? "Notifications : \(alertCount) élément(s) à traiter" : "Notifications")
    }

    private var greetingCard: some View {
        HStack(spacing: DS.Spacing.m) {
            Epaulette()
            VStack(alignment: .leading, spacing: 2) {
                Text("Bonjour \(profile?.greetingName ?? "Captain")")
                    .font(DS.Typography.largeTitle).foregroundStyle(DS.Palette.textPrimary)
                Text(profile?.jobTitle ?? "").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
                Text(profile?.aircraftSector ?? "").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
                Text(now.longFrench.capitalized).font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer(minLength: 0)
        }
        .card()
        .frame(maxWidth: 460)
    }

    /// Carte « Aujourd'hui » des références iPhone : date + trois compteurs (icône + chiffre + libellé).
    private var todayCounters: some View {
        let doneToday = tasks.filter { $0.completedAt.map { Calendar.current.isDateInToday($0) } ?? false }.count
        return HStack(spacing: DS.Spacing.m) {
            Image(systemName: "calendar").font(.title2).foregroundStyle(DS.Palette.brandOrange)
            VStack(alignment: .leading, spacing: 0) {
                Text("Bonjour \(profile?.greetingName ?? "Captain")").font(.headline).foregroundStyle(DS.Palette.textPrimary)
                Text(now.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).year().locale(Locale(identifier: "fr_FR"))).capitalized)
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer()
            counter(overdueTasks.count + urgentCases.count, "exclamationmark.triangle.fill", "Urgent", DS.Palette.urgent)
            counter(openTasks.filter { $0.status == .inProgress }.count + openCases.filter { $0.status == .inProgress }.count, "arrow.triangle.2.circlepath", "En cours", DS.Palette.cyan)
            counter(doneToday, "checkmark", "Fait", DS.Palette.done)
        }
        .card(padding: DS.Spacing.m)
    }

    private func counter(_ value: Int, _ icon: String, _ label: String, _ color: Color) -> some View {
        VStack(spacing: 1) {
            Text("\(value)").font(.system(.title2, design: .rounded).weight(.bold)).foregroundStyle(color).monospacedDigit()
            Label(label, systemImage: icon).labelStyle(.iconOnly).font(.caption2).foregroundStyle(color)
        }
        .frame(minWidth: 40)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label) : \(value)")
    }

    private var summaryCard: some View {
        HStack(alignment: .top, spacing: DS.Spacing.m) {
            Image(systemName: "scope").foregroundStyle(DS.Palette.cyan)
            Text(summaryText).font(.callout).foregroundStyle(DS.Palette.textPrimary)
            Spacer(minLength: 0)
        }
        .card(padding: DS.Spacing.m)
        .accessibilityLabel("Résumé : \(summaryText)")
    }

    // MARK: - KPI

    private var simulatorOpen: Int { openCases.filter { $0.category?.code == CategoryCode.simulator }.count }

    @ViewBuilder private var kpiRow: some View {
        if !isRegular && ThemeManager.shared.theme.layout.kpiStyleCompact {
            HStack(spacing: DS.Spacing.s) {
                kpiChip("flag.fill", priorities.count, DS.Palette.brandOrange, "Priorités") { TasksView(initialFilter: .today) }
                kpiChip("calendar", todayTasks.count, DS.Palette.accent, "Aujourd'hui") { TasksView(initialFilter: .today) }
                kpiChip("airplane", simulatorOpen, DS.Palette.cyan, "Simulateur") { CasesListView(filter: .category(CategoryCode.simulator)) }
                kpiChip("checklist", openTasks.count, DS.Palette.accent, "Tâches") { TasksView(initialFilter: .all) }
            }
        } else {
            kpiGrid
        }
    }

    private func kpiChip<D: View>(_ icon: String, _ value: Int, _ color: Color, _ label: String, @ViewBuilder destination: @escaping () -> D) -> some View {
        NavigationLink { destination() } label: {
            HStack(spacing: 6) {
                Image(systemName: icon).foregroundStyle(color)
                Text("\(value)").font(DS.Typography.metric.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).monospacedDigit()
                    .minimumScaleFactor(0.6)
            }
            .frame(maxWidth: .infinity)
            .card(padding: DS.Spacing.s, glow: color)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(label) : \(value)")
    }

    private var kpiGrid: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: isRegular ? 200 : 150), spacing: DS.Spacing.m)], spacing: DS.Spacing.m) {
            NavigationLink { TasksView(initialFilter: .today) } label: {
                KPITile(icon: "flag.fill", label: "Priorités", value: priorities.count, color: DS.Palette.brandOrange)
            }
            NavigationLink { TasksView(initialFilter: .all) } label: {
                KPITile(icon: "checklist", label: "Tâches", value: openTasks.count, color: DS.Palette.accent)
            }
            NavigationLink { CasesListView(filter: .category(CategoryCode.simulator)) } label: {
                KPITile(icon: "airplane", label: "Simulateur", value: simulatorOpen, color: DS.Palette.cyan)
            }
            NavigationLink { CasesListView(filter: .all) } label: {
                KPITile(icon: "folder.fill", label: "Dossiers", value: openCases.count, color: DS.Palette.brandGold)
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Grille de modules (iPhone)

    private var moduleGrid: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: DS.Spacing.m), count: 3), spacing: DS.Spacing.m) {
            NavigationLink { CasesListView(filter: .category(CategoryCode.simulator)) } label: {
                ModuleTile(icon: "gauge.with.dots.needle.67percent", title: "Simulateur", color: DS.Palette.accent, badge: simulatorOpen)
            }
            NavigationLink { CasesListView(filter: .category(CategoryCode.lineChecks)) } label: {
                ModuleTile(icon: "checkmark.seal", title: "Line Checks", color: DS.Palette.cyan, badge: count(CategoryCode.lineChecks))
            }
            NavigationLink { CasesListView(filter: .category(CategoryCode.groundCourses)) } label: {
                ModuleTile(icon: "graduationcap", title: "Cours au sol", color: DS.Palette.brandGold, badge: count(CategoryCode.groundCourses))
            }
            NavigationLink { CasesListView(filter: .category(CategoryCode.evaluationFlights)) } label: {
                ModuleTile(icon: "airplane.departure", title: "Vols d'éval.", color: DS.Palette.brandOrange, badge: count(CategoryCode.evaluationFlights))
            }
            NavigationLink { InboxView() } label: {
                ModuleTile(icon: "tray.full", title: "À traiter", color: DS.Palette.training, badge: memosToProcess.count)
            }
            NavigationLink { NotesListView() } label: {
                ModuleTile(icon: "note.text", title: "Notes", color: DS.Palette.accent)
            }
            NavigationLink { RemindersView() } label: {
                ModuleTile(icon: "bell", title: "Relances", color: DS.Palette.waiting, badge: waitingCases.count)
            }
            NavigationLink { SearchView() } label: {
                ModuleTile(icon: "magnifyingglass", title: "Recherche", color: DS.Palette.cyan)
            }
            NavigationLink { SettingsView() } label: {
                ModuleTile(icon: "gearshape", title: "Paramètres", color: DS.Palette.textSecondary)
            }
        }
        .buttonStyle(.plain)
    }

    private func count(_ code: String) -> Int { openCases.filter { $0.category?.code == code }.count }

    // MARK: - Graphiques (données réelles uniquement)

    private struct DomainCount: Identifiable { let id: String; let name: String; let value: Int }

    /// Dossiers actifs par domaine : barres horizontales classées, une seule teinte (partie d'un tout).
    private var domainCounts: [DomainCount] {
        categories.map { DomainCount(id: $0.code, name: $0.name, value: $0.openCases.count) }
            .filter { $0.value > 0 }
            .sorted { $0.value > $1.value }
    }

    private var domainSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Activité par domaine", icon: "chart.bar.xaxis")
            if domainCounts.isEmpty {
                Text("Aucun dossier actif.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            } else {
                Chart(domainCounts) { d in
                    BarMark(x: .value("Dossiers actifs", d.value), y: .value("Domaine", d.name), height: .fixed(14))
                        .foregroundStyle(DS.Palette.chartSeries)
                        .clipShape(UnevenRoundedRectangle(bottomTrailingRadius: 4, topTrailingRadius: 4))
                        .annotation(position: .trailing) {
                            Text("\(d.value)").font(.caption.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).monospacedDigit()
                        }
                }
                .chartXAxis(.hidden)
                .chartYAxis {
                    AxisMarks { _ in AxisValueLabel().foregroundStyle(DS.Palette.textSecondary) }
                }
                .frame(height: CGFloat(domainCounts.count) * 30 + 10)
                .accessibilityLabel("Dossiers actifs par domaine")
            }
        }
        .card()
    }

    private struct DayCount: Identifiable { let id: Date; let value: Int }

    /// Actions enregistrées (journal d'activité) sur les 7 derniers jours — une seule série.
    private var last7Days: [DayCount] {
        let cal = Calendar.current
        let today = cal.startOfDay(for: now)
        return (0..<7).reversed().map { offset in
            let day = cal.date(byAdding: .day, value: -offset, to: today)!
            return DayCount(id: day, value: activity.filter { cal.isDate($0.timestamp, inSameDayAs: day) }.count)
        }
    }

    private var last7DaysSection: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Activité des 7 derniers jours", icon: "chart.bar")
            Chart(last7Days) { d in
                BarMark(x: .value("Jour", d.id, unit: .day), y: .value("Actions", d.value), width: .ratio(0.55))
                    .foregroundStyle(DS.Palette.chartSeries.opacity(selectedDay == nil || Calendar.current.isDate(d.id, inSameDayAs: selectedDay!) ? 1 : 0.35))
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4))
                if let sel = selectedDay, let hit = last7Days.first(where: { Calendar.current.isDate($0.id, inSameDayAs: sel) }) {
                    RuleMark(x: .value("Jour", hit.id, unit: .day))
                        .foregroundStyle(DS.Palette.border)
                        .annotation(position: .top, overflowResolution: .init(x: .fit, y: .disabled)) {
                            Text("\(hit.id.formatted(.dateTime.weekday(.wide).day().locale(Locale(identifier: "fr_FR")))) : \(hit.value) action(s)")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(DS.Palette.textPrimary)
                                .padding(6)
                                .background(DS.Palette.cardElevated, in: RoundedRectangle(cornerRadius: 6))
                        }
                }
            }
            .chartXSelection(value: $selectedDay)
            .chartXAxis {
                AxisMarks(values: .stride(by: .day)) { _ in
                    AxisValueLabel(format: .dateTime.weekday(.abbreviated).locale(Locale(identifier: "fr_FR")), centered: true)
                        .foregroundStyle(DS.Palette.textSecondary)
                }
            }
            .chartYAxis {
                AxisMarks(position: .leading) { _ in
                    AxisGridLine().foregroundStyle(DS.Palette.border.opacity(0.5))
                    AxisValueLabel().foregroundStyle(DS.Palette.textSecondary)
                }
            }
            .frame(height: 160)
            .accessibilityLabel("Actions enregistrées par jour sur les 7 derniers jours")
            Text("Créations, mises à jour et changements de statut enregistrés dans l'application.")
                .font(.caption2).foregroundStyle(DS.Palette.textSecondary)
        }
        .card()
    }

    // MARK: - Colonne droite (iPad)

    private var todaySection: some View {
        let cal = Calendar.current
        let todayEvents = events.filter { !$0.isCancelled && cal.isDateInToday($0.startDate) }
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Agenda du jour", icon: "calendar")
            if todayEvents.isEmpty && todayTasks.isEmpty {
                Text("Rien de prévu aujourd'hui.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            }
            ForEach(todayEvents) { e in EventRow(event: e, conflict: false) }
            ForEach(todayTasks.prefix(4)) { t in TaskRow(task: t) }
        }
        .card()
    }

    private struct DeadlineCount: Identifiable { let id: String; let name: String; let icon: String; let value: Int }

    /// Échéances à 30 jours par domaine : liste de jauges (nom, barre, chiffre).
    private var deadlineCounts: [DeadlineCount] {
        let horizon = now.addingTimeInterval(OverdueCalculator.Horizon.next30d.interval)
        func inWindow(_ d: Date?) -> Bool { d.map { $0 >= now && $0 <= horizon } ?? false }
        return categories.compactMap { c in
            let n = openTasks.filter { $0.effectiveCategory?.code == c.code && inWindow($0.dueDate) }.count
                + events.filter { !$0.isCancelled && $0.category?.code == c.code && inWindow($0.startDate) }.count
            return n > 0 ? DeadlineCount(id: c.code, name: c.name, icon: c.icon, value: n) : nil
        }
        .sorted { $0.value > $1.value }
    }

    private var deadlinesSection: some View {
        let maxValue = max(deadlineCounts.map(\.value).max() ?? 1, 1)
        return VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader("Échéances (30 jours)", icon: "calendar.badge.clock")
            if deadlineCounts.isEmpty {
                Text("Aucune échéance dans les 30 jours.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            }
            ForEach(deadlineCounts) { d in
                HStack(spacing: DS.Spacing.s) {
                    Image(systemName: d.icon).foregroundStyle(DS.Palette.textSecondary).frame(width: 20)
                    Text(d.name).font(.subheadline).foregroundStyle(DS.Palette.textPrimary).lineLimit(1)
                    Spacer(minLength: DS.Spacing.s)
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(DS.Palette.chartTrack)
                            Capsule().fill(DS.Palette.chartSeries).frame(width: geo.size.width * CGFloat(d.value) / CGFloat(maxValue))
                        }
                    }
                    .frame(width: 80, height: 6)
                    Text("\(d.value)").font(.subheadline.weight(.semibold)).monospacedDigit().frame(minWidth: 20, alignment: .trailing)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(d.name) : \(d.value) échéance(s)")
            }
        }
        .card()
    }

    /// Alertes et actions : uniquement des faits enregistrés (retards, validations, relances).
    private var alertsSection: some View {
        let toValidate = memos.filter { $0.processingStatus == .awaitingValidation }.count
        let overdueCases = openCases.filter(\.isOverdue).count
        let toReschedule = openCases.filter { $0.status == .toReschedule }.count
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Alertes et actions", icon: "exclamationmark.triangle")
            if overdueTasks.isEmpty && toValidate == 0 && overdueCases == 0 && toReschedule == 0 && waitingCases.isEmpty {
                Label("Aucune alerte", systemImage: "checkmark.circle").font(.subheadline).foregroundStyle(DS.Palette.done)
            }
            if !overdueTasks.isEmpty {
                alertRow("clock.badge.exclamationmark", "Tâches en retard", overdueTasks.count, DS.Palette.urgent) { TasksView(initialFilter: .overdue) }
            }
            if overdueCases > 0 {
                alertRow("folder.badge.minus", "Dossiers en retard", overdueCases, DS.Palette.urgent) { CasesListView(filter: .overdue) }
            }
            if toReschedule > 0 {
                alertRow("calendar.badge.exclamationmark", "À reprogrammer", toReschedule, DS.Palette.soon) { CasesListView(filter: .all) }
            }
            if toValidate > 0 {
                alertRow("checkmark.rectangle.stack", "Analyses à valider", toValidate, DS.Palette.training) { InboxView() }
            }
            if !waitingCases.isEmpty {
                alertRow("hourglass", "En attente de réponse", waitingCases.count, DS.Palette.waiting) { CasesListView(filter: .waiting) }
            }
        }
        .card()
    }

    private func alertRow<D: View>(_ icon: String, _ title: String, _ value: Int, _ color: Color, @ViewBuilder destination: @escaping () -> D) -> some View {
        NavigationLink {
            destination()
        } label: {
            HStack {
                Image(systemName: icon).foregroundStyle(color).frame(width: 22)
                Text(title).font(.subheadline).foregroundStyle(DS.Palette.textPrimary)
                Spacer()
                Text("\(value)").font(.caption.weight(.bold)).foregroundStyle(.white)
                    .padding(.horizontal, 8).padding(.vertical, 2).background(color, in: Capsule())
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .padding(DS.Spacing.s)
            .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: DS.Radius.m))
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
