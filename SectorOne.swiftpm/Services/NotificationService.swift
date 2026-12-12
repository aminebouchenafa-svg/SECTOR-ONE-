import Foundation
import SwiftData
import UserNotifications

/// Moteur de rappels locaux (§16).
///
/// iOS limite à 64 le nombre de notifications locales en attente : seuls les
/// 60 rappels les plus proches sont programmés dans le système, les suivants
/// passent à l'état « En attente de créneau » et sont reprogrammés à chaque
/// ouverture de l'application (`resync`). Aucune exécution permanente en
/// arrière-plan n'est supposée.
@MainActor
final class NotificationService: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationService()
    static let systemSlotLimit = 60

    enum Action: String {
        case done = "DONE", snoozeHour = "SNOOZE_1H", snoozeTomorrow = "SNOOZE_TOMORROW", open = "OPEN"
    }
    static let categoryIdentifier = "SECTORONE_REMINDER"

    var container: ModelContainer?
    var onOpenEntity: ((UUID, String) -> Void)?
    var onOpenBriefing: (() -> Void)?

    private var center: UNUserNotificationCenter { UNUserNotificationCenter.current() }

    func configure(container: ModelContainer) {
        self.container = container
        center.delegate = self
        let actions = [
            UNNotificationAction(identifier: Action.done.rawValue, title: "Marquer comme terminé", options: []),
            UNNotificationAction(identifier: Action.snoozeHour.rawValue, title: "Reporter d'une heure", options: []),
            UNNotificationAction(identifier: Action.snoozeTomorrow.rawValue, title: "Reporter à demain", options: []),
            UNNotificationAction(identifier: Action.open.rawValue, title: "Ouvrir le dossier", options: [.foreground])
        ]
        center.setNotificationCategories([UNNotificationCategory(identifier: Self.categoryIdentifier, actions: actions,
                                                                 intentIdentifiers: [], options: [])])
    }

    @discardableResult
    func requestAuthorization() async -> Bool {
        (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    func authorizationStatus() async -> UNAuthorizationStatus {
        await center.notificationSettings().authorizationStatus
    }

    /// Reprogramme les notifications système à partir de la base (source de vérité).
    func resync() async {
        guard let context = container?.mainContext else { return }
        let now = Date()
        let active = [ReminderStatus.scheduled.rawValue, ReminderStatus.pendingSlot.rawValue]
        let descriptor = FetchDescriptor<ReminderItem>(sortBy: [SortDescriptor(\.triggerDate)])
        let all = (try? context.fetch(descriptor)) ?? []
        let upcoming = all.filter { active.contains($0.statusRaw) && $0.triggerDate > now }
        let passed = all.filter { $0.status == .scheduled && $0.triggerDate <= now }
        for r in passed { r.status = .delivered }

        let slotted = Array(upcoming.prefix(Self.systemSlotLimit - 1)) // 1 place réservée au briefing
        let overflow = upcoming.dropFirst(Self.systemSlotLimit)
        var wanted = Set(slotted.map(\.notificationIdentifier))
        wanted.insert(Self.briefingIdentifier)

        let pending = await center.pendingNotificationRequests()
        let stale = pending.map(\.identifier).filter { !wanted.contains($0) }
        center.removePendingNotificationRequests(withIdentifiers: stale)

        let existing = Set(pending.map(\.identifier))
        for r in slotted {
            r.status = .scheduled
            if !existing.contains(r.notificationIdentifier) { await schedule(r) }
        }
        for r in overflow { r.status = .pendingSlot }
        try? context.save()
        await scheduleBriefing(hour: context.profile.briefingHour, minute: context.profile.briefingMinute)
    }

    static let briefingIdentifier = "sectorone.briefing.daily"

    /// Invitation quotidienne à consulter le Morning Briefing (le briefing est calculé à l'ouverture de l'app :
    /// aucune exécution en arrière-plan n'est supposée).
    func scheduleBriefing(hour: Int, minute: Int) async {
        center.removePendingNotificationRequests(withIdentifiers: [Self.briefingIdentifier])
        guard UserDefaults.standard.object(forKey: "briefing.enabled") as? Bool ?? true else { return }
        let content = UNMutableNotificationContent()
        content.title = "Morning Briefing"
        content.body = "Vos priorités du jour sont prêtes."
        content.sound = .default
        content.userInfo = ["briefing": true]
        var comps = DateComponents()
        comps.hour = hour
        comps.minute = minute
        try? await center.add(UNNotificationRequest(identifier: Self.briefingIdentifier, content: content,
                                                    trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: true)))
    }

    private func schedule(_ reminder: ReminderItem) async {
        let content = UNMutableNotificationContent()
        content.title = reminder.title
        content.body = reminder.body.isEmpty ? "Rappel SECTOR ONE" : reminder.body
        content.sound = .default
        content.categoryIdentifier = Self.categoryIdentifier
        content.threadIdentifier = reminder.linkedEntityID?.uuidString ?? "general"
        content.userInfo = ["reminderID": reminder.id.uuidString,
                            "entityID": reminder.linkedEntityID?.uuidString ?? "",
                            "entityType": reminder.linkedEntityTypeRaw]
        let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: reminder.triggerDate)
        let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
        try? await center.add(UNNotificationRequest(identifier: reminder.notificationIdentifier, content: content, trigger: trigger))
    }

    func cancel(_ reminder: ReminderItem) {
        center.removePendingNotificationRequests(withIdentifiers: [reminder.notificationIdentifier])
    }

    func pendingSystemCount() async -> Int { await center.pendingNotificationRequests().count }

    // MARK: - Délégué

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let reminderID = (info["reminderID"] as? String).flatMap(UUID.init)
        let entityID = (info["entityID"] as? String).flatMap(UUID.init)
        let entityType = info["entityType"] as? String ?? "case"
        let action = response.actionIdentifier
        if info["briefing"] as? Bool == true {
            await MainActor.run { self.onOpenBriefing?() }
            return
        }
        await MainActor.run {
            self.handle(action: action, reminderID: reminderID, entityID: entityID, entityType: entityType)
        }
        await resync()
    }

    private func handle(action: String, reminderID: UUID?, entityID: UUID?, entityType: String) {
        guard let context = container?.mainContext, let reminderID else { return }
        let descriptor = FetchDescriptor<ReminderItem>(predicate: #Predicate { $0.id == reminderID })
        guard let reminder = try? context.fetch(descriptor).first else { return }
        switch Action(rawValue: action) {
        case .done:
            reminder.status = .done
            if entityType == "task", let entityID {
                let taskDescriptor = FetchDescriptor<TaskItem>(predicate: #Predicate { $0.id == entityID })
                if let task = try? context.fetch(taskDescriptor).first { task.status = .done }
            }
        case .snoozeHour:
            reminder.triggerDate = Date().addingTimeInterval(3600)
            reminder.notificationIdentifier = UUID().uuidString
            reminder.status = .scheduled
        case .snoozeTomorrow:
            let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Date())!
            reminder.triggerDate = Calendar.current.date(bySettingHour: context.profile.defaultReminderHour,
                                                         minute: context.profile.defaultReminderMinute, second: 0, of: tomorrow) ?? tomorrow
            reminder.notificationIdentifier = UUID().uuidString
            reminder.status = .scheduled
        case .open, .none:
            reminder.status = .delivered
            if let entityID { onOpenEntity?(entityID, entityType) }
        }
        try? context.save()
    }
}
