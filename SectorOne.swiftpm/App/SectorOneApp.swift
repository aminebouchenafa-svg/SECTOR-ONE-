import SwiftUI
import SwiftData
#if canImport(UIKit)
import UIKit
#endif

@main
struct SectorOneApp: App {
    @State private var appState = AppState()
    @State private var settings = AppSettings.shared
    @State private var lock = AppLock.shared
    @Environment(\.scenePhase) private var scenePhase
    private let container: ModelContainer

    init() {
        container = PersistenceController.makeContainer()
        NotificationService.shared.configure(container: container)
        AppLock.shared.lockAtLaunchIfNeeded()
        #if canImport(UIKit)
        // iPad et Mac (Catalyst) : skin « grand écran » distinct de l'iPhone.
        ThemeManager.shared.isLargeDevice = UIDevice.current.userInterfaceIdiom != .phone
        #endif
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appState)
                .environment(settings)
                .themeProvider()
                .overlay {
                    if lock.isLocked { LockView().transition(.opacity) }
                }
                .task { await startup() }
                .onChange(of: scenePhase) { _, phase in
                    switch phase {
                    case .background: lock.didEnterBackground()
                    case .active:
                        lock.willEnterForeground()
                        Task {
                            await NotificationService.shared.resync()
                            await MemoProcessor.shared.processQueue(context: container.mainContext)
                        }
                    default: break
                    }
                }
                .onOpenURL { url in appState.handle(url: url) }
        }
        .modelContainer(container)
        .commands {
            // Navigation au clavier (iPad avec clavier, Mac). Les mêmes données, aucun effet sur elles.
            CommandMenu("Aller à") {
                ForEach(Array(Self.shortcutModules.enumerated()), id: \.offset) { index, module in
                    Button(module.title) { go(to: module) }
                        .keyboardShortcut(KeyEquivalent(Character(String(index + 1))), modifiers: .command)
                }
                Divider()
                Button("Ouvrir l'agenda à côté") { appState.secondaryModule = .agenda }
                    .keyboardShortcut("\\", modifiers: [.command, .option])
                Button("Fermer le module à côté") { appState.secondaryModule = nil }
                    .keyboardShortcut("w", modifiers: [.command, .shift])
            }
            CommandMenu("Capture") {
                Button("Nouveau mémo vocal") { appState.startRecording() }.keyboardShortcut("r", modifiers: [.command, .shift])
                Button("Nouvelle tâche") { appState.showNewTask = true }.keyboardShortcut("n", modifiers: .command)
                Button("Nouvelle note") { appState.showNewNote = true }.keyboardShortcut("n", modifiers: [.command, .option])
                Button("Nouveau dossier") { appState.showNewCase = true }.keyboardShortcut("d", modifiers: [.command, .shift])
                Button("Recherche universelle") { appState.showSearch = true }.keyboardShortcut("f", modifiers: .command)
                Button("Assistant IA") { appState.showAssistant = true }.keyboardShortcut("a", modifiers: [.command, .shift])
            }
        }

        // Fenêtre supplémentaire (iPad multifenêtre, Mac) : un module dans sa propre fenêtre,
        // sur les mêmes données. Le micro y reste déclenché uniquement par un geste.
        WindowGroup("Module", for: AppModule.self) { $module in
            ModuleWindow(module: module ?? .home)
                .environment(settings)
                .themeProvider()
        }
        .modelContainer(container)
    }

    static let shortcutModules: [AppModule] = [.home, .briefing, .memos, .cases, .agenda, .tasks, .simulator, .lineChecks, .settings]

    private func go(to module: AppModule) {
        appState.sidebarSelection = .module(module)
        switch module {
        case .home: appState.tab = .dashboard
        case .cases: appState.tab = .cases
        case .agenda: appState.tab = .agenda
        case .tasks: appState.tab = .tasks
        default: break
        }
    }

    @MainActor
    private func startup() async {
        let context = container.mainContext
        RecoveryService.recoverOrphanRecordings(context: context)
        NotificationService.shared.onOpenEntity = { id, type in appState.open(entityID: id, type: type) }
        NotificationService.shared.onOpenBriefing = { appState.showBriefing = true }
        NetworkMonitor.shared.onBecameOnline = {
            Task { await MemoProcessor.shared.processQueue(context: context) }
        }
        await NotificationService.shared.resync()
        await MemoProcessor.shared.processQueue(context: context)
    }
}

/// Contenu d'une fenêtre supplémentaire : un module, avec son propre état de navigation.
struct ModuleWindow: View {
    let module: AppModule
    @State private var appState = AppState()

    var body: some View {
        NavigationStack {
            ModuleRouter(module: module, layoutClass: .padPortrait)
        }
        .environment(appState)
        .fullScreenCover(isPresented: $appState.showRecorder) { RecordingView() }
        .sheet(isPresented: $appState.showNewTask) { NavigationStack { TaskEditorView(task: nil, presetCase: nil) } }
        .sheet(isPresented: $appState.showNewNote) { NavigationStack { NoteEditorView(note: nil) } }
        .sheet(isPresented: $appState.showSearch) { NavigationStack { SearchView() } }
        .sheet(item: $appState.openEntity) { link in NavigationStack { EntityRouterView(link: link) } }
    }
}
