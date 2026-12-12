import SwiftUI
import Observation

/// État de navigation global.
@MainActor
@Observable
final class AppState {
    enum Tab: Hashable { case dashboard, cases, record, agenda, tasks }

    enum SidebarItem: Hashable {
        case dashboard, inbox, memos, notes, cases, agenda, tasks, reminders, search, settings
        case category(String)
        case module(AppModule)
    }

    struct EntityLink: Identifiable, Hashable {
        let id: UUID
        let type: String
    }

    var tab: Tab = .dashboard
    var sidebarSelection: SidebarItem? = .dashboard
    var showRecorder = false
    var showNewNote = false
    var showNewTask = false
    var showNewCase = false
    var showAssistant = false
    var showAppearanceStudio = false
    var showBriefing = false
    /// Dossier sélectionné dans le Command Center (affiché dans le panneau contextuel).
    var selectedCaseID: UUID?
    /// Mode Focus : un seul dossier, sans distraction.
    var focusCaseID: UUID?
    /// Second module affiché côte à côte dans le Command Center (écran partagé).
    var secondaryModule: AppModule?
    var showSearch = false
    var openEntity: EntityLink?

    func startRecording() { showRecorder = true }

    func open(entityID: UUID, type: String) {
        openEntity = EntityLink(id: entityID, type: type)
    }

    /// URL scheme `sectorone://record`, `sectorone://task/new`, `sectorone://note/new`, `sectorone://today`
    /// (raccourcis, bouton Action via Raccourcis). Le lancement de l'enregistrement reste une action volontaire.
    func handle(url: URL) {
        guard url.scheme == "sectorone" else { return }
        switch url.host {
        case "record": showRecorder = true
        case "task": showNewTask = true
        case "note": showNewNote = true
        case "today": tab = .dashboard; sidebarSelection = .dashboard
        default: break
        }
    }
}
