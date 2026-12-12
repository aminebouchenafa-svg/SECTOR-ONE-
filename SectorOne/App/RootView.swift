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
                CommandCenterView()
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
        .sheet(isPresented: $appState.showAssistant) {
            NavigationStack { AssistantView() }
        }
        .sheet(isPresented: $appState.showAppearanceStudio) {
            NavigationStack { AppearanceStudioView() }
        }
        .fullScreenCover(isPresented: Binding(get: { appState.focusCaseID != nil }, set: { if !$0 { appState.focusCaseID = nil } })) {
            if let id = appState.focusCaseID { FocusModeView(caseID: id) }
        }
        .overlay(alignment: .top) { ThemePreviewBanner() }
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
