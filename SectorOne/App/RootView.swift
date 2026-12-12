import SwiftUI
import SwiftData
import SectorOneCore

/// iPhone : barre d'onglets à 5 accès, micro au centre (§6).
/// iPad / Mac : navigation latérale.
struct RootView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Query private var profiles: [UserProfile]

    var body: some View {
        @Bindable var appState = appState
        Group {
            if let profile = profiles.first, !profile.hasCompletedOnboarding {
                OnboardingView(profile: profile)
            } else if sizeClass == .regular {
                SidebarRootView()
            } else {
                TabRootView()
            }
        }
        .fullScreenCover(isPresented: $appState.showRecorder) {
            RecordingView()
        }
        .sheet(isPresented: $appState.showNewNote) {
            NavigationStack { NoteEditorView(note: nil) }
        }
        .sheet(isPresented: $appState.showNewTask) {
            NavigationStack { TaskEditorView(task: nil, presetCase: nil) }
        }
        .sheet(isPresented: $appState.showNewCase) {
            NavigationStack { CaseEditorView(trainingCase: nil, presetCategory: nil) }
        }
        .sheet(isPresented: $appState.showSearch) {
            NavigationStack { SearchView() }
        }
        .sheet(item: $appState.openEntity) { link in
            NavigationStack { EntityRouterView(link: link) }
        }
    }
}

struct TabRootView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var appState = appState
        // Barre système masquée : barre sur mesure avec micro central surélevé (images de référence).
        TabView(selection: $appState.tab) {
            NavigationStack { DashboardView() }
                .toolbar(.hidden, for: .tabBar)
                .tag(AppState.Tab.dashboard)
            NavigationStack { CasesListView(filter: .all) }
                .toolbar(.hidden, for: .tabBar)
                .tag(AppState.Tab.cases)
            NavigationStack { AgendaView() }
                .toolbar(.hidden, for: .tabBar)
                .tag(AppState.Tab.agenda)
            NavigationStack { TasksView() }
                .toolbar(.hidden, for: .tabBar)
                .tag(AppState.Tab.tasks)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            SectorTabBar(selection: $appState.tab) { appState.startRecording() }
        }
    }
}

struct SidebarRootView: View {
    @Environment(AppState.self) private var appState
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder)
    private var categories: [TrainingCategory]
    @Query private var memos: [Memo]

    private var inboxCount: Int { memos.filter { $0.processingStatus.needsAttention }.count }

    var body: some View {
        @Bindable var appState = appState
        NavigationSplitView {
            List(selection: $appState.sidebarSelection) {
                SectorOneLogo(size: 84, showsWordmark: true)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, DS.Spacing.s)
                    .listRowBackground(Color.clear)
                Section {
                    Button {
                        appState.startRecording()
                    } label: {
                        Label("Nouveau mémo vocal", systemImage: "mic.fill").foregroundStyle(DS.Palette.accent).fontWeight(.semibold)
                    }
                    .keyboardShortcut("r", modifiers: [.command, .shift])
                }
                Section("Pilotage") {
                    Label("Tableau de bord", systemImage: "square.grid.2x2").tag(AppState.SidebarItem.dashboard)
                    Label("Boîte de réception", systemImage: "tray")
                        .badge(inboxCount)
                        .tag(AppState.SidebarItem.inbox)
                    Label("Mémos vocaux", systemImage: "waveform").tag(AppState.SidebarItem.memos)
                    Label("Notes", systemImage: "note.text").tag(AppState.SidebarItem.notes)
                    Label("Dossiers", systemImage: "folder").tag(AppState.SidebarItem.cases)
                    Label("Agenda", systemImage: "calendar").tag(AppState.SidebarItem.agenda)
                    Label("Tâches", systemImage: "checklist").tag(AppState.SidebarItem.tasks)
                    Label("Rappels et relances", systemImage: "bell").tag(AppState.SidebarItem.reminders)
                    Label("Recherche", systemImage: "magnifyingglass").tag(AppState.SidebarItem.search)
                }
                Section("Activités") {
                    ForEach(categories) { category in
                        Label(category.name, systemImage: category.icon)
                            .foregroundStyle(DS.Palette.textPrimary)
                            .badge(category.openCases.count)
                            .tag(AppState.SidebarItem.category(category.code))
                    }
                }
                Section {
                    Label("Paramètres", systemImage: "gearshape").tag(AppState.SidebarItem.settings)
                }
            }
            .scrollContentBackground(.hidden)
            .background(AppBackground().ignoresSafeArea())
            .navigationTitle("")
        } detail: {
            NavigationStack {
                switch appState.sidebarSelection ?? .dashboard {
                case .dashboard: DashboardView()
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
                }
            }
        }
    }
}

/// Ouvre l'entité visée par une notification.
struct EntityRouterView: View {
    let link: AppState.EntityLink
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Group {
            if let c = fetchCase() {
                CaseDetailView(trainingCase: c)
            } else if let t = fetchTask() {
                TaskEditorView(task: t, presetCase: nil)
            } else {
                EmptyStateView(icon: "questionmark.folder", title: "Élément introuvable", message: "Il a peut-être été supprimé.")
            }
        }
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Fermer") { dismiss() } } }
    }

    private func fetchCase() -> TrainingCase? {
        let id = link.id
        return try? context.fetch(FetchDescriptor<TrainingCase>(predicate: #Predicate { $0.id == id })).first
    }
    private func fetchTask() -> TaskItem? {
        let id = link.id
        return try? context.fetch(FetchDescriptor<TaskItem>(predicate: #Predicate { $0.id == id })).first
    }
}
