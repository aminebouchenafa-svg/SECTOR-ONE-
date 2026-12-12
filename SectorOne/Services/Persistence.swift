import Foundation
import SwiftData
import SectorOneCore

/// Emplacements de stockage local. Les fichiers audio et pièces jointes sont
/// protégés par la protection de données iOS (chiffrés tant que l'appareil
/// est verrouillé depuis le démarrage) et exclus de la sauvegarde iCloud
/// système : la sauvegarde est gérée par l'application (§38).
enum AppPaths {
    static var applicationSupport: URL {
        let url = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("SectorOne", isDirectory: true)
        ensureDirectory(url)
        return url
    }

    static var recordings: URL { protectedDirectory("Recordings") }
    static var attachments: URL { protectedDirectory("Attachments") }
    static var storeURL: URL { applicationSupport.appendingPathComponent("SectorOne.store") }

    static func recordingURL(_ fileName: String) -> URL { recordings.appendingPathComponent(fileName) }

    private static func protectedDirectory(_ name: String) -> URL {
        let url = applicationSupport.appendingPathComponent(name, isDirectory: true)
        ensureDirectory(url)
        return url
    }

    private static func ensureDirectory(_ url: URL) {
        let fm = FileManager.default
        if !fm.fileExists(atPath: url.path) {
            #if os(iOS)
            try? fm.createDirectory(at: url, withIntermediateDirectories: true,
                                    attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
            #else
            try? fm.createDirectory(at: url, withIntermediateDirectories: true)
            #endif
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            var mutable = url
            try? mutable.setResourceValues(values)
        }
    }
}

enum PersistenceController {
    /// Conteneur principal. La synchronisation CloudKit est désactivée en Phase 1
    /// (§38 : facultative, activée seulement avec consentement explicite).
    @MainActor
    static func makeContainer(inMemory: Bool = false) -> ModelContainer {
        let schema = Schema(versionedSchema: SectorOneSchemaV1.self)
        let configuration = inMemory
            ? ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
            : ModelConfiguration(schema: schema, url: AppPaths.storeURL, cloudKitDatabase: .none)
        do {
            let container = try ModelContainer(for: schema, migrationPlan: SectorOneMigrationPlan.self, configurations: [configuration])
            Seeder.seedIfNeeded(container.mainContext)
            return container
        } catch {
            // On ne supprime JAMAIS la base existante : on démarre en mémoire et l'erreur est affichée.
            StartupDiagnostics.shared.storeError = error.localizedDescription
            let fallback = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
            let container = try! ModelContainer(for: schema, configurations: [fallback])
            Seeder.seedIfNeeded(container.mainContext)
            return container
        }
    }
}

@MainActor
final class StartupDiagnostics {
    static let shared = StartupDiagnostics()
    var storeError: String?
}

/// Initialisation des catégories par défaut, du profil et du dictionnaire.
enum Seeder {
    @MainActor
    static func seedIfNeeded(_ context: ModelContext) {
        let profileCount = (try? context.fetchCount(FetchDescriptor<UserProfile>())) ?? 0
        if profileCount == 0 { context.insert(UserProfile()) }

        let categoryCount = (try? context.fetchCount(FetchDescriptor<TrainingCategory>())) ?? 0
        if categoryCount == 0 {
            for (index, def) in CategoryCatalog.all.enumerated() {
                let category = TrainingCategory(code: def.code, name: def.name, colorHex: def.colorHex, icon: def.icon,
                                                sortOrder: index, isSystem: true)
                context.insert(category)
                for (subIndex, sub) in def.subcategories.enumerated() {
                    let child = TrainingCategory(code: "\(def.code).\(subIndex)", name: sub, colorHex: def.colorHex,
                                                 icon: def.icon, sortOrder: subIndex)
                    child.parent = category
                    context.insert(child)
                }
            }
        }

        let termCount = (try? context.fetchCount(FetchDescriptor<DictionaryTerm>())) ?? 0
        if termCount == 0 {
            var variantsByCanonical: [String: [String]] = [:]
            for (variant, canonical) in AviationDictionary.defaultVariants { variantsByCanonical[canonical, default: []].append(variant) }
            for term in AviationDictionary.defaultTerms {
                context.insert(DictionaryTerm(term: term, variants: (variantsByCanonical[term] ?? []).joined(separator: "; ")))
            }
        }
        try? context.save()
    }
}

/// Journal d'activité (§12 historique). N'enregistre jamais de contenu
/// confidentiel dans les journaux techniques (os_log) — uniquement en base locale.
enum ActivityLogger {
    static func log(_ context: ModelContext, entityID: UUID, type: String, action: String, from old: String? = nil, to new: String? = nil) {
        context.insert(ActivityLogEntry(entityID: entityID, entityType: type, actionType: action, previousValue: old, newValue: new))
    }
}

extension ModelContext {
    var profile: UserProfile {
        if let p = try? fetch(FetchDescriptor<UserProfile>()).first { return p }
        let p = UserProfile()
        insert(p)
        return p
    }

    func rootCategories() -> [TrainingCategory] {
        let descriptor = FetchDescriptor<TrainingCategory>(sortBy: [SortDescriptor(\.sortOrder)])
        return ((try? fetch(descriptor)) ?? []).filter { $0.parent == nil }
    }

    func category(code: String) -> TrainingCategory? {
        let descriptor = FetchDescriptor<TrainingCategory>(predicate: #Predicate { $0.code == code })
        return try? fetch(descriptor).first
    }
}
