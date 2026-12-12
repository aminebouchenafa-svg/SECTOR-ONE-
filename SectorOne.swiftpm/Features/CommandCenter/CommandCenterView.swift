import SwiftUI
import SwiftData
import Charts

/// SECTOR ONE Command Center — expérience iPad / Mac dédiée (jamais l'interface iPhone étirée) :
/// navigation latérale permanente ou rétractable, tableau de bord Bento personnalisable,
/// panneau contextuel droit masquable et redimensionnable, barre de commande.
struct CommandCenterView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var showContext = true
    @State private var didInitContext = false
    /// Part de largeur du module principal quand deux modules sont affichés côte à côte.
    @AppStorage("commandCenter.splitFraction") private var splitFraction = 0.58

    var body: some View {
        @Bindable var appState = appState
        GeometryReader { geo in
            let layoutClass = AdaptiveLayoutManager.layoutClass(width: geo.size.width, horizontalSizeClass: sizeClass)
            NavigationSplitView(columnVisibility: $columnVisibility) {
                CommandSidebar(selection: $appState.sidebarSelection)
                    .navigationSplitViewColumnWidth(min: 220, ideal: 250, max: 300)
            } detail: {
                splitDetail(layoutClass: layoutClass)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    QuickActionBar().padding(.bottom, DS.Spacing.s)
                }
                .inspector(isPresented: $showContext) {
                    ContextPanel()
                        .inspectorColumnWidth(min: 280, ideal: 330, max: 440)
                }
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Button { withAnimation { showContext.toggle() } } label: {
                            Image(systemName: "sidebar.right")
                        }
                        .keyboardShortcut("i", modifiers: [.command, .option])
                        .accessibilityLabel(showContext ? "Masquer le panneau contextuel" : "Afficher le panneau contextuel")
                    }
                }
            }
            .onAppear {
                guard !didInitContext else { return }
                didInitContext = true
                showContext = layoutClass.showsContextPanelByDefault
            }
        }
    }

    /// Module principal, et éventuellement un second module à côté (poignée de redimensionnement).
    @ViewBuilder
    private func splitDetail(layoutClass: AdaptiveLayoutClass) -> some View {
        GeometryReader { geo in
            HStack(spacing: 0) {
                NavigationStack {
                    destination(appState.sidebarSelection ?? .module(.home), layoutClass: appState.secondaryModule == nil ? layoutClass : .padPortrait)
                }
                .frame(width: appState.secondaryModule == nil ? geo.size.width : geo.size.width * splitFraction)
                if let second = appState.secondaryModule {
                    SplitHandle(fraction: $splitFraction, totalWidth: geo.size.width)
                    NavigationStack {
                        ModuleRouter(module: second, layoutClass: .padPortrait)
                            .toolbar {
                                ToolbarItem(placement: .cancellationAction) {
                                    Button("Fermer", systemImage: "xmark") { withAnimation { appState.secondaryModule = nil } }
                                        .accessibilityLabel("Fermer le second module")
                                }
                            }
                    }
                    .frame(maxWidth: .infinity)
                    .transition(.move(edge: .trailing))
                }
            }
        }
    }

    @ViewBuilder
    private func destination(_ item: AppState.SidebarItem, layoutClass: AdaptiveLayoutClass) -> some View {
        switch item {
        case .dashboard: CommandCenterDashboard(layoutClass: layoutClass)
        case .inbox: InboxView()
        case .memos: MemoListView()
        case .notes: NotesListView()
        case .cases: CasesListView(filter: .all)
        case .agenda: AgendaView()
        case .tasks: TasksView()
        case .reminders: RemindersView()
        case .search: SearchView()
        case .settings: SettingsView()
        case .category(let code): CasesListView(filter: .category(code))
        case .module(let m): ModuleRouter(module: m, layoutClass: layoutClass)
        }
    }
}

/// Écran associé à chaque module (une seule implémentation par fonction, quel que soit le skin).
struct ModuleRouter: View {
    let module: AppModule
    var layoutClass: AdaptiveLayoutClass = .phone

    var body: some View {
        switch module {
        case .home: CommandCenterDashboard(layoutClass: layoutClass)
        case .briefing: BriefingView()
        case .memos: MemoListView()
        case .notes: NotesListView()
        case .cases: CasesListView(filter: .all)
        case .agenda: AgendaView()
        case .tasks: TasksView()
        case .reminders: RemindersView()
        case .personnel: PeopleListView()
        case .reports: ReportsView()
        case .assistant: AssistantView()
        case .inbox: InboxView()
        case .search: SearchView()
        case .settings: SettingsView()
        case .simulator: SimulatorView()
        case .lineChecks: LineChecksView()
        case .lineTraining: TrainingTrackListView(kind: .lineTraining)
        case .plTraining: TrainingTrackListView(kind: .plTraining)
        case .evaluationFlights: TrainingTrackListView(kind: .evaluation)
        case .groundCourses: GroundCoursesView()
        case .projects: ProjectsView()
        case .documentation:
            CasesListView(filter: .category(module.categoryCode ?? ""))
        }
    }
}

/// Poignée verticale pour redimensionner l'écran partagé (glisser, ou flèches au clavier via VoiceOver).
struct SplitHandle: View {
    @Binding var fraction: Double
    let totalWidth: CGFloat
    @State private var startFraction: Double?

    var body: some View {
        ZStack {
            Rectangle().fill(DS.Palette.border).frame(width: 1)
            Capsule().fill(DS.Palette.textSecondary.opacity(0.6)).frame(width: 5, height: 44)
        }
        .frame(width: 14)
        .contentShape(Rectangle())
        .pointerHover()
        .gesture(
            DragGesture(minimumDistance: 2, coordinateSpace: .global)
                .onChanged { value in
                    guard totalWidth > 0 else { return }
                    let start = startFraction ?? fraction
                    startFraction = start
                    fraction = min(0.75, max(0.3, start + Double(value.translation.width / totalWidth)))
                }
                .onEnded { _ in startFraction = nil }
        )
        .accessibilityElement()
        .accessibilityLabel("Séparateur de l'écran partagé")
        .accessibilityValue("\(Int(fraction * 100)) %")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: fraction = min(0.75, fraction + 0.05)
            case .decrement: fraction = max(0.3, fraction - 0.05)
            @unknown default: break
            }
        }
    }
}

// MARK: - Navigation latérale

struct CommandSidebar: View {
    @Binding var selection: AppState.SidebarItem?
    @Environment(AppState.self) private var appState
    @Environment(\.openWindow) private var openWindow
    @Environment(\.supportsMultipleWindows) private var supportsMultipleWindows
    @Query private var memos: [Memo]
    @Query(sort: \TrainingCase.updatedAt) private var cases: [TrainingCase]

    private struct SidebarSection: Identifiable { let id: String; let modules: [AppModule] }
    private let sections: [SidebarSection] = [
        .init(id: "Pilotage", modules: [.home, .briefing, .memos, .inbox, .cases]),
        .init(id: "Formation", modules: [.simulator, .lineTraining, .plTraining, .evaluationFlights, .lineChecks, .groundCourses]),
        .init(id: "Organisation", modules: [.personnel, .agenda, .tasks, .reminders, .notes, .projects]),
        .init(id: "Analyse", modules: [.reports, .documentation, .assistant, .search])
    ]

    private func badge(_ m: AppModule) -> Int {
        if m == .inbox { return memos.filter { $0.processingStatus.needsAttention }.count }
        if let code = m.categoryCode { return cases.filter { $0.status.isOpen && $0.category?.code == code }.count }
        return 0
    }

    var body: some View {
        List(selection: $selection) {
            SectorOneLogo(size: 88)
                .frame(maxWidth: .infinity)
                .padding(.vertical, DS.Spacing.s)
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
            ForEach(sections) { section in
                Section(section.id) {
                    ForEach(section.modules) { m in row(m) }
                }
            }
            Section { row(.settings) }
        }
        .listStyle(.sidebar)
        .scrollContentBackground(.hidden)
        .background(AppBackground().ignoresSafeArea())
        .navigationTitle("")
    }

    private func row(_ m: AppModule) -> some View {
        let item = AppState.SidebarItem.module(m)
        let selected = selection == item || (m == .home && selection == .dashboard)
        return HStack(spacing: DS.Spacing.m) {
            Image(systemName: m.symbol)
                .frame(width: 22)
                .foregroundStyle(selected ? SidebarSelectionBackground.selectedForeground : DS.Palette.accent)
            Text(m.title)
                .foregroundStyle(selected ? SidebarSelectionBackground.selectedForeground : DS.Palette.textPrimary)
            Spacer()
            let b = badge(m)
            if b > 0 {
                Text("\(b)").font(.caption2.weight(.bold)).monospacedDigit()
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(DS.Palette.brandOrange.opacity(selected ? 0.0 : 0.85), in: Capsule())
                    .foregroundStyle(.white)
            }
        }
        .font(.subheadline.weight(selected ? .semibold : .regular))
        .padding(.vertical, 4)
        .listRowBackground(SidebarSelectionBackground(selected: selected).padding(.horizontal, 6))
        .tag(item)
        .contextMenu {
            Button("Ouvrir à côté", systemImage: "rectangle.split.2x1") { withAnimation { appState.secondaryModule = m } }
            if supportsMultipleWindows {
                Button("Ouvrir dans une nouvelle fenêtre", systemImage: "macwindow.badge.plus") { openWindow(value: m) }
            }
        }
        .accessibilityLabel(m.title)
    }
}

struct LabeledCount: Identifiable { let id: String; let value: Int }
struct DayCount: Identifiable { let id: Date; let value: Int }
struct StatusCount: Identifiable { let status: CaseStatus; let count: Int; var id: String { status.rawValue } }

// MARK: - Configuration des widgets

enum DashboardWidget: String, CaseIterable, Codable, Identifiable {
    case kpis, priorities, activeCases, simulatorNext, lineChecks, evaluationProgress, domainChart, last7Days, deadlines, recentActivity, memosInbox
    var id: String { rawValue }

    var title: String {
        switch self {
        case .kpis: return "Indicateurs principaux"
        case .priorities: return "Priorités opérationnelles"
        case .activeCases: return "Dossiers actifs"
        case .simulatorNext: return "Prochaines séances simulateur"
        case .lineChecks: return "Contrôles en ligne"
        case .evaluationProgress: return "Progression des vols d'évaluation"
        case .domainChart: return "Activité par domaine"
        case .last7Days: return "Activité des 7 derniers jours"
        case .deadlines: return "Échéances importantes"
        case .recentActivity: return "Activités récentes"
        case .memosInbox: return "Mémos à traiter"
        }
    }

    var symbol: String {
        switch self {
        case .kpis: return "square.grid.2x2"
        case .priorities: return "flag"
        case .activeCases: return "folder"
        case .simulatorNext: return "gauge.with.dots.needle.67percent"
        case .lineChecks: return "checkmark.seal"
        case .evaluationProgress: return "checklist.checked"
        case .domainChart: return "chart.bar.xaxis"
        case .last7Days: return "chart.bar"
        case .deadlines: return "calendar.badge.clock"
        case .recentActivity: return "clock.arrow.circlepath"
        case .memosInbox: return "tray.full"
        }
    }
}

/// Hauteur d'une carte : compacte, normale ou haute.
enum WidgetHeight: Int, Codable, CaseIterable {
    case compact = 1, regular = 2, tall = 3
    var label: String {
        switch self { case .compact: return "Compacte"; case .regular: return "Normale"; case .tall: return "Haute" }
    }
    /// Hauteur minimale de la carte (la rangée prend la plus haute de ses cartes).
    var minHeight: CGFloat {
        switch self { case .compact: return 0; case .regular: return 240; case .tall: return 420 }
    }
}

struct WidgetConfig: Codable, Identifiable, Equatable {
    var kind: DashboardWidget
    var span: Int
    var visible: Bool
    var height: WidgetHeight = .regular
    var id: String { kind.rawValue }

    init(_ kind: DashboardWidget, _ span: Int, _ height: WidgetHeight = .regular, visible: Bool = true) {
        self.kind = kind
        self.span = span
        self.height = height
        self.visible = visible
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kind = try c.decode(DashboardWidget.self, forKey: .kind)
        span = try c.decode(Int.self, forKey: .span)
        visible = try c.decode(Bool.self, forKey: .visible)
        height = try c.decodeIfPresent(WidgetHeight.self, forKey: .height) ?? .regular
    }

    /// Disposition initiale propre à chaque skin (même contenu, composition différente).
    static func defaults(for preset: BentoPreset) -> [WidgetConfig] {
        switch preset {
        case .runway: // Neon Aviation : indicateurs en bandeau, priorités et dossiers en vis-à-vis
            return [.init(.kpis, 4, .compact), .init(.priorities, 2), .init(.activeCases, 2), .init(.simulatorNext, 1),
                    .init(.lineChecks, 1), .init(.evaluationProgress, 2), .init(.domainChart, 2), .init(.last7Days, 2),
                    .init(.deadlines, 2), .init(.recentActivity, 2), .init(.memosInbox, 2)]
        case .cinema: // Obsidian Gold : grandes cartes, priorités en vedette, rythme ample
            return [.init(.kpis, 4, .compact), .init(.priorities, 3, .tall), .init(.deadlines, 1, .tall), .init(.activeCases, 2),
                    .init(.evaluationProgress, 2), .init(.domainChart, 2), .init(.last7Days, 2), .init(.simulatorNext, 2),
                    .init(.lineChecks, 2), .init(.memosInbox, 2), .init(.recentActivity, 2)]
        case .cockpit: // Holographic HUD : instruments denses, petites cartes nombreuses
            return [.init(.kpis, 4, .compact), .init(.simulatorNext, 1), .init(.lineChecks, 1), .init(.evaluationProgress, 1),
                    .init(.memosInbox, 1), .init(.priorities, 2, .tall), .init(.last7Days, 2), .init(.domainChart, 2),
                    .init(.activeCases, 2), .init(.deadlines, 2), .init(.recentActivity, 2, .compact)]
        case .gallery: // Titanium Glass : composition aérée, graphiques mis en avant
            return [.init(.kpis, 4, .compact), .init(.last7Days, 2, .tall), .init(.priorities, 2, .tall), .init(.activeCases, 2),
                    .init(.deadlines, 2), .init(.domainChart, 2), .init(.evaluationProgress, 2), .init(.simulatorNext, 2),
                    .init(.lineChecks, 2), .init(.recentActivity, 2), .init(.memosInbox, 2)]
        }
    }
}

/// Configuration persistée PAR SKIN et par appareil. Les widgets ajoutés dans une version
/// ultérieure sont ajoutés automatiquement à la fin.
enum WidgetStore {
    static func key(_ skin: SkinID) -> String { "commandCenter.widgets.v2.\(skin.rawValue)" }

    static func load(skin: SkinID) -> [WidgetConfig] {
        let defaults = WidgetConfig.defaults(for: SkinCatalog.theme(skin).layout.bentoPreset)
        guard let data = UserDefaults.standard.data(forKey: key(skin)),
              var list = try? JSONDecoder().decode([WidgetConfig].self, from: data) else { return defaults }
        for d in defaults where !list.contains(where: { $0.kind == d.kind }) { list.append(d) }
        return list
    }

    static func save(_ list: [WidgetConfig], skin: SkinID) {
        if let data = try? JSONEncoder().encode(list) { UserDefaults.standard.set(data, forKey: key(skin)) }
    }
}

// MARK: - Tableau de bord Bento

struct CommandCenterDashboard: View {
    var layoutClass: AdaptiveLayoutClass
    @Environment(AppState.self) private var appState
    @Query private var profiles: [UserProfile]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(sort: \TaskItem.dueDate) private var tasks: [TaskItem]
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]
    @Query(sort: \AgendaEvent.startDate) private var events: [AgendaEvent]
    @Query(sort: \ActivityLogEntry.timestamp, order: .reverse) private var activity: [ActivityLogEntry]
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder)
    private var categories: [TrainingCategory]

    @State private var widgets: [WidgetConfig] = WidgetStore.load(skin: ThemeManager.shared.theme.id)
    @State private var loadedSkin: SkinID = ThemeManager.shared.theme.id
    @State private var showEditor = false
    @State private var selectedDay: Date?

    private let now = Date()
    private var columns: Int { max(layoutClass.bentoColumns, 2) }
    private var openCases: [TrainingCase] { cases.filter { $0.status.isOpen && !$0.isInformation } }
    private var openTasks: [TaskItem] { tasks.filter { $0.status.isOpen && !$0.isArchived } }
    private var overdueTasks: [TaskItem] { openTasks.filter(\.isOverdue) }
    private var priorities: [TaskItem] {
        openTasks.filter { $0.isOverdue || ($0.dueDate.map { $0 < now.addingTimeInterval(2 * 86_400) } ?? false) || $0.priority <= .high }
            .sorted { a, b in
                if a.isOverdue != b.isOverdue { return a.isOverdue }
                if a.priority != b.priority { return a.priority < b.priority }
                return (a.dueDate ?? .distantFuture) < (b.dueDate ?? .distantFuture)
            }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: ThemeManager.shared.theme.layout.bentoSpacing) {
                header
                BentoLayout(columns: columns, spacing: ThemeManager.shared.theme.layout.bentoSpacing) {
                    ForEach(widgets.filter(\.visible)) { config in
                        widget(config.kind)
                            .frame(minHeight: config.height.minHeight)
                            .bentoSpan(min(config.span, columns))
                            .pointerHover()
                            .draggable(config.kind.rawValue) {
                                Label(config.kind.title, systemImage: config.kind.symbol).padding(8).background(.regularMaterial, in: Capsule())
                            }
                            .dropDestination(for: String.self) { items, _ in
                                guard let raw = items.first, let moved = DashboardWidget(rawValue: raw) else { return false }
                                move(moved, before: config.kind)
                                return true
                            }
                    }
                }
            }
            .padding(DS.Spacing.l)
            .padding(.bottom, DS.Spacing.xxl)
        }
        .screenBackground()
        .navigationTitle("")
        .sheet(isPresented: $showEditor) {
            NavigationStack { WidgetEditor(widgets: $widgets, maxSpan: 4, skin: loadedSkin) }
        }
        .onChange(of: widgets) { _, new in WidgetStore.save(new, skin: loadedSkin) }
        .onChange(of: ThemeManager.shared.theme.id) { _, skin in
            // Chaque skin a sa propre disposition (initiale ou personnalisée).
            loadedSkin = skin
            widgets = WidgetStore.load(skin: skin)
        }
    }

    private func move(_ moved: DashboardWidget, before target: DashboardWidget) {
        guard moved != target, let from = widgets.firstIndex(where: { $0.kind == moved }) else { return }
        let item = widgets.remove(at: from)
        let to = widgets.firstIndex(where: { $0.kind == target }) ?? widgets.count
        widgets.insert(item, at: to)
        Haptics.tap()
    }

    // MARK: En-tête

    private var header: some View {
        HStack(alignment: .center, spacing: DS.Spacing.l) {
            Epaulette()
            VStack(alignment: .leading, spacing: 2) {
                Text("Bonjour \(profiles.first?.greetingName ?? "Captain")")
                    .font(DS.Typography.largeTitle).foregroundStyle(DS.Palette.textPrimary)
                Text("\(profiles.first?.jobTitle ?? "") · \(profiles.first?.aircraftSector ?? "")")
                    .font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
                Text(now.longFrench.capitalized).font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer()
            Menu {
                Button("Personnaliser le tableau de bord", systemImage: "square.grid.3x2") { showEditor = true }
                Button("Studio d'apparence", systemImage: "paintpalette") { appState.showAppearanceStudio = true }
                Button("Restaurer la disposition initiale", systemImage: "arrow.counterclockwise") {
                    widgets = WidgetConfig.defaults(for: ThemeManager.shared.theme.layout.bentoPreset)
                }
            } label: {
                Label("Disposition", systemImage: "slider.horizontal.3").labelStyle(.iconOnly).font(.title3).padding(10)
            }
            .accessibilityLabel("Options du tableau de bord")
        }
        .card()
    }

    // MARK: Widgets

    @ViewBuilder
    private func widget(_ kind: DashboardWidget) -> some View {
        switch kind {
        case .kpis: kpis
        case .priorities: container(kind) { prioritiesContent }
        case .activeCases: container(kind) { activeCasesContent }
        case .simulatorNext: container(kind) { simulatorContent }
        case .lineChecks: container(kind) { lineChecksContent }
        case .evaluationProgress: container(kind) { evaluationContent }
        case .domainChart: container(kind) { domainChart }
        case .last7Days: container(kind) { last7DaysChart }
        case .deadlines: container(kind) { deadlinesContent }
        case .recentActivity: container(kind) { recentContent }
        case .memosInbox: container(kind) { memosContent }
        }
    }

    private func container<Content: View>(_ kind: DashboardWidget, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            SectionHeader(kind.title, icon: kind.symbol)
            content()
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .card()
    }

    private var kpis: some View {
        let sim = openCases.filter { $0.category?.code == CategoryCode.simulator }.count
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: DS.Spacing.m), count: columns >= 3 ? 4 : 2), spacing: DS.Spacing.m) {
            NavigationLink { TasksView(initialFilter: .today) } label: { KPITile(icon: "flag.fill", label: "Priorités", value: priorities.count, color: DS.Palette.brandOrange) }
            NavigationLink { TasksView(initialFilter: .all) } label: { KPITile(icon: "checklist", label: "Tâches", value: openTasks.count, color: DS.Palette.accent) }
            NavigationLink { CasesListView(filter: .category(CategoryCode.simulator)) } label: { KPITile(icon: "airplane", label: "Simulateur", value: sim, color: DS.Palette.cyan) }
            NavigationLink { CasesListView(filter: .all) } label: { KPITile(icon: "folder.fill", label: "Dossiers", value: openCases.count, color: DS.Palette.brandGold) }
        }
        .buttonStyle(.plain)
    }

    private var prioritiesContent: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if priorities.isEmpty { empty("Aucune action prioritaire.") }
            ForEach(priorities.prefix(6)) { TaskRow(task: $0) }
        }
    }

    private var activeCasesContent: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if openCases.isEmpty { empty("Aucun dossier actif.") }
            ForEach(openCases.prefix(6)) { c in
                Button { appState.selectedCaseID = c.id } label: {
                    CaseRow(trainingCase: c)
                        .padding(4)
                        .background(appState.selectedCaseID == c.id ? DS.Palette.accent.opacity(0.12) : .clear,
                                    in: RoundedRectangle(cornerRadius: DS.Radius.m))
                }
                .buttonStyle(.plain)
                .contextMenu {
                    Button("Mode Focus", systemImage: "scope") { appState.focusCaseID = c.id }
                }
            }
        }
    }

    private var simulatorContent: some View {
        let next = events.filter { $0.kind == .simulator && !$0.isCancelled && $0.startDate >= Calendar.current.startOfDay(for: now) }.prefix(4)
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if next.isEmpty { empty("Aucune séance programmée.") }
            ForEach(next) { EventRow(event: $0, conflict: false, showDate: true) }
        }
    }

    /// Répartition des dossiers Line Checks par statut (icône + libellé + nombre : jamais la couleur seule).
    private var lineChecksContent: some View {
        let lc = cases.filter { $0.category?.code == CategoryCode.lineChecks && !$0.isInformation }
        let groups = Dictionary(grouping: lc, by: \.status).map { StatusCount(status: $0.key, count: $0.value.count) }.sorted { $0.count > $1.count }
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if groups.isEmpty { empty("Aucun dossier Line Check.") }
            ForEach(groups) { g in
                HStack {
                    StatusBadge(style: g.status.style)
                    Spacer()
                    Text("\(g.count)").font(.headline).monospacedDigit().foregroundStyle(DS.Palette.textPrimary)
                }
            }
        }
    }

    private var evaluationContent: some View {
        let followed = cases.filter { $0.progressTotal != nil && $0.status.isOpen }
        return VStack(alignment: .leading, spacing: DS.Spacing.m) {
            if followed.isEmpty { empty("Aucune progression déclarée.") }
            ForEach(followed.prefix(5)) { c in
                VStack(alignment: .leading, spacing: 4) {
                    Text(c.title).font(.subheadline.weight(.medium)).foregroundStyle(DS.Palette.textPrimary).lineLimit(1)
                    ProgressBarView(completed: c.progressCompleted ?? 0, total: c.progressTotal ?? 1, color: DS.Palette.chartSeries)
                }
            }
            Text("Progression déclarée dans les mémos ; ne vaut pas aptitude.").font(.caption2).foregroundStyle(DS.Palette.textSecondary)
        }
    }

    private var domainCounts: [LabeledCount] {
        categories.map { LabeledCount(id: $0.name, value: $0.openCases.count) }.filter { $0.value > 0 }.sorted { $0.value > $1.value }
    }

    @ViewBuilder private var domainChart: some View {
        if domainCounts.isEmpty { empty("Aucun dossier actif.") } else {
            Chart(domainCounts) { item in
                BarMark(x: .value("Dossiers actifs", item.value), y: .value("Domaine", item.id), height: .fixed(14))
                    .foregroundStyle(DS.Palette.chartSeries)
                    .clipShape(UnevenRoundedRectangle(bottomTrailingRadius: 4, topTrailingRadius: 4))
                    .annotation(position: .trailing) {
                        Text("\(item.value)").font(.caption.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).monospacedDigit()
                    }
            }
            .chartXAxis(.hidden)
            .chartYAxis { AxisMarks { _ in AxisValueLabel().foregroundStyle(DS.Palette.textSecondary) } }
            .frame(height: CGFloat(domainCounts.count) * 28 + 10)
        }
    }

    private var last7: [DayCount] {
        let cal = Calendar.current
        let today = cal.startOfDay(for: now)
        return (0..<7).reversed().map { off in
            let d = cal.date(byAdding: .day, value: -off, to: today)!
            return DayCount(id: d, value: activity.filter { cal.isDate($0.timestamp, inSameDayAs: d) }.count)
        }
    }

    private var last7DaysChart: some View {
        Chart(last7) { item in
            BarMark(x: .value("Jour", item.id, unit: .day), y: .value("Actions", item.value), width: .ratio(0.55))
                .foregroundStyle(DS.Palette.chartSeries.opacity(selectedDay == nil || Calendar.current.isDate(item.id, inSameDayAs: selectedDay!) ? 1 : 0.35))
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4))
            if let sel = selectedDay, let hit = last7.first(where: { Calendar.current.isDate($0.id, inSameDayAs: sel) }) {
                RuleMark(x: .value("Jour", hit.id, unit: .day))
                    .foregroundStyle(DS.Palette.border)
                    .annotation(position: .top, overflowResolution: .init(x: .fit, y: .disabled)) {
                        Text("\(hit.value) action(s)").font(.caption.weight(.medium)).padding(6)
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
        .frame(height: 150)
    }

    private var deadlinesContent: some View {
        let horizon = now.addingTimeInterval(30 * 86_400)
        let items: [(String, Date, String)] =
            openTasks.compactMap { t in t.dueDate.flatMap { $0 >= now && $0 <= horizon ? (t.title, $0, "checklist") : nil } }
            + events.filter { !$0.isCancelled && $0.startDate >= now && $0.startDate <= horizon }.map { ($0.title, $0.startDate, "calendar") }
            + openCases.compactMap { c in c.dueDate.flatMap { $0 >= now && $0 <= horizon ? (c.title, $0, "flag") : nil } }
        let sorted = items.sorted { $0.1 < $1.1 }.prefix(7)
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if sorted.isEmpty { empty("Aucune échéance dans les 30 jours.") }
            ForEach(Array(sorted.enumerated()), id: \.offset) { _, item in
                HStack(spacing: DS.Spacing.m) {
                    Text(item.1.shortFrench).font(.caption.weight(.semibold)).monospacedDigit()
                        .padding(.horizontal, 8).padding(.vertical, 4)
                        .background(DS.Palette.backgroundSecondary, in: RoundedRectangle(cornerRadius: 6))
                    Image(systemName: item.2).foregroundStyle(DS.Palette.accent)
                    Text(item.0).font(.subheadline).foregroundStyle(DS.Palette.textPrimary).lineLimit(1)
                }
            }
        }
    }

    private var recentContent: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if activity.isEmpty { empty("Aucune activité enregistrée.") }
            ForEach(activity.prefix(6)) { a in
                HStack {
                    Image(systemName: "circle.fill").font(.system(size: 6)).foregroundStyle(DS.Palette.accent)
                    Text(a.actionType.capitalized).font(.subheadline).foregroundStyle(DS.Palette.textPrimary)
                    if let v = a.newValue { Text(v).font(.caption).foregroundStyle(DS.Palette.textSecondary).lineLimit(1) }
                    Spacer()
                    Text(a.timestamp.formatted(.relative(presentation: .named).locale(Locale(identifier: "fr_FR"))))
                        .font(.caption2).foregroundStyle(DS.Palette.textSecondary)
                }
            }
        }
    }

    private var memosContent: some View {
        let pending = memos.filter { $0.processingStatus.needsAttention }
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if pending.isEmpty { empty("Tous les mémos sont traités.") }
            ForEach(pending.prefix(4)) { m in
                NavigationLink { MemoDetailView(memo: m) } label: { MemoRow(memo: m) }.buttonStyle(.plain)
            }
        }
    }

    private func empty(_ text: String) -> some View {
        Text(text).font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
    }
}

/// Personnalisation : ordre, visibilité, largeur des cartes ; restauration.
struct WidgetEditor: View {
    @Binding var widgets: [WidgetConfig]
    let maxSpan: Int
    let skin: SkinID
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        List {
            Section {
                ForEach($widgets) { $w in
                    HStack {
                        Toggle(isOn: $w.visible) { Label(w.kind.title, systemImage: w.kind.symbol) }
                        Picker("Largeur", selection: $w.span) {
                            ForEach(1...maxSpan, id: \.self) { Text("\($0) col.").tag($0) }
                        }
                        .labelsHidden()
                        .frame(width: 90)
                        Picker("Hauteur", selection: $w.height) {
                            ForEach(WidgetHeight.allCases, id: \.self) { Text($0.label).tag($0) }
                        }
                        .labelsHidden()
                        .frame(width: 110)
                    }
                }
                .onMove { widgets.move(fromOffsets: $0, toOffset: $1) }
            } footer: {
                Text("Glissez pour réordonner (ou faites glisser les cartes directement sur le tableau de bord). Largeur et hauteur par carte ; la largeur s'adapte aux colonnes disponibles. Disposition enregistrée pour le skin « \(SkinCatalog.theme(skin).name) ».")
            }
            Section {
                Button("Restaurer la configuration initiale", role: .destructive) {
                    widgets = WidgetConfig.defaults(for: SkinCatalog.theme(skin).layout.bentoPreset)
                }
            }
        }
        .environment(\.editMode, .constant(.active))
        .navigationTitle("Tableau de bord")
        .toolbar { ToolbarItem(placement: .confirmationAction) { Button("OK") { dismiss() } } }
    }
}

// MARK: - Panneau contextuel droit

struct ContextPanel: View {
    @Environment(AppState.self) private var appState
    @Query(sort: \AgendaEvent.startDate) private var events: [AgendaEvent]
    @Query(sort: \TaskItem.dueDate) private var tasks: [TaskItem]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]

    private let now = Date()
    private var openTasks: [TaskItem] { tasks.filter { $0.status.isOpen && !$0.isArchived } }
    private var waiting: [TrainingCase] { cases.filter { $0.status.isOpen && $0.status.isWaiting } }
    private var selectedCase: TrainingCase? { appState.selectedCaseID.flatMap { id in cases.first { $0.id == id } } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                if let c = selectedCase { selectedCard(c) }
                todayCard
                upcomingCard
                followUpsCard
                urgentCard
                suggestionsCard
            }
            .padding(DS.Spacing.m)
        }
        .background(AppBackground().ignoresSafeArea())
    }

    private func selectedCard(_ c: TrainingCase) -> some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            HStack {
                SectionHeader("Dossier sélectionné", icon: "folder")
                Button { appState.selectedCaseID = nil } label: { Image(systemName: "xmark.circle.fill") }
                    .foregroundStyle(DS.Palette.textSecondary).accessibilityLabel("Désélectionner")
            }
            CaseRow(trainingCase: c)
            if let desc = c.caseDescription.split(separator: "\n").first {
                Text(desc).font(.caption).foregroundStyle(DS.Palette.textSecondary).lineLimit(4)
            }
            ForEach(c.taskList.filter { $0.status.isOpen }.prefix(4)) { TaskRow(task: $0, showCase: false) }
            HStack {
                Button("Ouvrir") { appState.open(entityID: c.id, type: "case") }.buttonStyle(.bordered)
                Button("Mode Focus", systemImage: "scope") { appState.focusCaseID = c.id }.buttonStyle(.borderedProminent)
            }
            .font(.subheadline)
        }
        .card(padding: DS.Spacing.m)
    }

    private var todayCard: some View {
        let today = events.filter { !$0.isCancelled && Calendar.current.isDateInToday($0.startDate) }
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Agenda du jour", icon: "calendar")
            if today.isEmpty { Text("Rien de prévu.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary) }
            ForEach(today) { EventRow(event: $0, conflict: false) }
        }
        .card(padding: DS.Spacing.m)
    }

    private var upcomingCard: some View {
        let horizon = now.addingTimeInterval(7 * 86_400)
        let due = openTasks.filter { $0.dueDate.map { $0 >= now && $0 <= horizon } ?? false }.prefix(5)
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Prochaines échéances (7 j)", icon: "calendar.badge.clock")
            if due.isEmpty { Text("Aucune échéance.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary) }
            ForEach(due) { TaskRow(task: $0) }
        }
        .card(padding: DS.Spacing.m)
    }

    private var followUpsCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Relances", icon: "arrowshape.turn.up.right")
            if waiting.isEmpty { Text("Aucune demande en attente.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary) }
            ForEach(waiting.prefix(5)) { c in
                Button { appState.selectedCaseID = c.id } label: { CaseRow(trainingCase: c) }.buttonStyle(.plain)
            }
        }
        .card(padding: DS.Spacing.m)
    }

    private var urgentCard: some View {
        let urgent = openTasks.filter { $0.isOverdue || $0.priority <= .high }.prefix(5)
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Alertes et tâches urgentes", icon: "exclamationmark.triangle")
            if urgent.isEmpty { Label("Aucune alerte", systemImage: "checkmark.circle").font(.subheadline).foregroundStyle(DS.Palette.done) }
            ForEach(urgent) { TaskRow(task: $0) }
        }
        .card(padding: DS.Spacing.m)
    }

    /// Suggestions calculées par des règles locales à partir des données — ce n'est pas une IA.
    private var suggestionsCard: some View {
        let suggestions = LocalSuggestions.make(memos: memos, cases: cases, tasks: openTasks)
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Suggestions", icon: "sparkles")
            if suggestions.isEmpty { Text("Aucune suggestion.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary) }
            ForEach(suggestions, id: \.self) { s in
                Label(s, systemImage: "lightbulb").font(.subheadline).foregroundStyle(DS.Palette.textPrimary)
            }
            Text("Calculées localement (règles), à partir de vos données.").font(.caption2).foregroundStyle(DS.Palette.textSecondary)
        }
        .card(padding: DS.Spacing.m)
    }
}

/// Suggestions déterministes (jamais présentées comme une IA).
enum LocalSuggestions {
    static func make(memos: [Memo], cases: [TrainingCase], tasks: [TaskItem]) -> [String] {
        var out: [String] = []
        let toValidate = memos.filter { $0.processingStatus == .awaitingValidation }.count
        if toValidate > 0 { out.append("Valider \(toValidate) analyse(s) de mémo en attente") }
        let followDue = cases.filter { $0.status.isOpen && ($0.followUpNextDate.map { $0 <= Date() } ?? false) }.count
        if followDue > 0 { out.append("Relancer \(followDue) demande(s) arrivée(s) à échéance") }
        let reschedule = cases.filter { $0.status == .toReschedule }.count
        if reschedule > 0 { out.append("Reprogrammer \(reschedule) élément(s)") }
        let overdue = tasks.filter(\.isOverdue).count
        if overdue > 0 { out.append("Traiter ou reporter \(overdue) tâche(s) en retard") }
        let noDate = tasks.filter { $0.dueDate == nil && $0.priority <= .high }.count
        if noDate > 0 { out.append("Donner une échéance à \(noDate) tâche(s) prioritaire(s)") }
        return out
    }
}

// MARK: - Mode Focus

struct FocusModeView: View {
    let caseID: UUID
    @Environment(AppState.self) private var appState
    @Query private var cases: [TrainingCase]

    var body: some View {
        NavigationStack {
            Group {
                if let c = cases.first(where: { $0.id == caseID }) {
                    CaseDetailView(trainingCase: c)
                } else {
                    EmptyStateView(icon: "questionmark.folder", title: "Dossier introuvable", message: "Il a peut-être été supprimé.")
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Quitter le mode Focus", systemImage: "xmark") { appState.focusCaseID = nil }
                        .keyboardShortcut(.escape, modifiers: [])
                }
            }
        }
    }
}
