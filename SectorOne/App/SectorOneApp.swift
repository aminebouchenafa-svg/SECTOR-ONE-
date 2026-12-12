import SwiftUI
import SwiftData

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
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appState)
                .environment(settings)
                .preferredColorScheme(colorScheme)
                .tint(DS.Palette.accent)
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
    }

    private var colorScheme: ColorScheme? {
        switch settings.appearance {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }

    @MainActor
    private func startup() async {
        let context = container.mainContext
        RecoveryService.recoverOrphanRecordings(context: context)
        NotificationService.shared.onOpenEntity = { id, type in appState.open(entityID: id, type: type) }
        NetworkMonitor.shared.onBecameOnline = {
            Task { await MemoProcessor.shared.processQueue(context: context) }
        }
        await NotificationService.shared.resync()
        await MemoProcessor.shared.processQueue(context: context)
    }
}
