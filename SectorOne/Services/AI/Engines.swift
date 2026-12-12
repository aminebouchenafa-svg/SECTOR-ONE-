import Foundation
import Network
import Observation
import SectorOneCore
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Surveillance de la connexion (file d'attente des analyses externes).
@MainActor
@Observable
final class NetworkMonitor {
    static let shared = NetworkMonitor()
    private(set) var isOnline = true
    var onBecameOnline: (() -> Void)?
    private let monitor = NWPathMonitor()

    private init() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            Task { @MainActor in
                guard let self else { return }
                let wasOffline = !self.isOnline
                self.isOnline = online
                if online && wasOffline { self.onBecameOnline?() }
            }
        }
        monitor.start(queue: DispatchQueue(label: "sectorone.network"))
    }
}

// MARK: - Apple Foundation Models (sur l'appareil)

#if canImport(FoundationModels)
@available(iOS 26.0, macOS 26.0, macCatalyst 26.0, *)
struct AppleFoundationModelsEngine: LanguageModelEngine {
    let identifier = "apple-foundation-models"
    let displayName = "Apple Intelligence (sur l'appareil)"
    let isExternal = false

    func availability() async -> EngineAvailability {
        switch SystemLanguageModel.default.availability {
        case .available: return .available
        case .unavailable(let reason): return .unavailable(String(describing: reason))
        }
    }

    func complete(system: String, user: String, jsonSchema: String) async throws -> String {
        // Le modèle local a une fenêtre de contexte réduite : schéma compacté.
        let compactSchema = jsonSchema.components(separatedBy: .whitespacesAndNewlines).joined()
        let session = LanguageModelSession(instructions: system + "\n\nSchéma JSON à respecter strictement :\n" + compactSchema)
        let response = try await session.respond(to: user)
        return response.content
    }
}
#endif

// MARK: - API Claude (externe, consentement requis)

/// Appel HTTP direct à l'API Messages d'Anthropic (pas de SDK Swift officiel).
/// La clé est lue dans le Trousseau à chaque appel ; elle n'est jamais journalisée.
/// Sorties structurées (`output_config.format`) avec le schéma de l'application,
/// puis validation locale stricte de toute façon.
struct ClaudeAPIEngine: LanguageModelEngine {
    let identifier = "claude-api"
    let displayName = "API Claude"
    let isExternal = true
    var model: String
    var isOnline: Bool

    static let endpoint = URL(string: "https://api.anthropic.com/v1/messages")!

    enum ClaudeError: LocalizedError {
        case missingKey, http(Int, String), refusal(String?), emptyResponse
        var errorDescription: String? {
            switch self {
            case .missingKey: return "Aucune clé API Claude enregistrée."
            case .http(let code, let type): return "Erreur API (\(code)\(type.isEmpty ? "" : ", \(type)"))."
            case .refusal(let cat): return "Le modèle a refusé la requête\(cat.map { " (\($0))" } ?? "")."
            case .emptyResponse: return "Réponse vide."
            }
        }
    }

    func availability() async -> EngineAvailability {
        guard KeychainStore.get(KeychainStore.claudeAPIKeyAccount)?.isEmpty == false else {
            return .unavailable("clé API manquante (Réglages › Intelligence artificielle)")
        }
        return isOnline ? .available : .unavailable("pas de connexion Internet")
    }

    func complete(system: String, user: String, jsonSchema: String) async throws -> String {
        do {
            return try await send(system: system, user: user, schema: jsonSchema)
        } catch ClaudeError.http(400, _) {
            // Si le schéma de sortie structurée est refusé, on réessaie sans contrainte :
            // la validation locale reste la garantie.
            return try await send(system: system, user: user, schema: nil)
        }
    }

    private func send(system: String, user: String, schema: String?) async throws -> String {
        guard let key = KeychainStore.get(KeychainStore.claudeAPIKeyAccount), !key.isEmpty else { throw ClaudeError.missingKey }
        var request = URLRequest(url: Self.endpoint, timeoutInterval: 180)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.setValue(key, forHTTPHeaderField: "x-api-key")
        request.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        // Repli automatique côté serveur si le modèle refuse (voir AI_SERVICE.md).
        request.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")

        var outputConfig: [String: Any] = ["effort": "medium"]
        if let schema, let schemaObject = try? JSONSerialization.jsonObject(with: Data(schema.utf8)) {
            outputConfig["format"] = ["type": "json_schema", "schema": schemaObject]
        }
        let body: [String: Any] = [
            "model": model,
            "max_tokens": 16000,
            "system": system,
            "messages": [["role": "user", "content": user]],
            "output_config": outputConfig,
            "fallbacks": "default"
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        guard status == 200, let json else {
            let errorType = ((json?["error"] as? [String: Any])?["type"] as? String) ?? ""
            throw ClaudeError.http(status, errorType)
        }
        if json["stop_reason"] as? String == "refusal" {
            let category = (json["stop_details"] as? [String: Any])?["category"] as? String
            throw ClaudeError.refusal(category)
        }
        let blocks = json["content"] as? [[String: Any]] ?? []
        let text = blocks.filter { $0["type"] as? String == "text" }.compactMap { $0["text"] as? String }.joined()
        guard !text.isEmpty else { throw ClaudeError.emptyResponse }
        return text
    }
}

/// Sélection du moteur selon les réglages et la disponibilité.
enum EngineFactory {
    enum Selection {
        case engine(LanguageModelEngine?)          // nil = règles locales
        case waitForNetwork(String)                // moteur externe choisi mais hors ligne → file d'attente
    }

    @MainActor
    static func select(settings: AppSettings, isOnline: Bool) -> Selection {
        switch settings.engine {
        case .rules:
            return .engine(nil)
        case .appleOnDevice:
            #if canImport(FoundationModels)
            if #available(iOS 26.0, macOS 26.0, macCatalyst 26.0, *) { return .engine(AppleFoundationModelsEngine()) }
            #endif
            return .engine(nil)
        case .claude:
            guard settings.externalAIConsent else { return .engine(nil) }
            guard isOnline else { return .waitForNetwork("Analyse externe en attente de connexion.") }
            return .engine(ClaudeAPIEngine(model: settings.claudeModel, isOnline: isOnline))
        }
    }
}
