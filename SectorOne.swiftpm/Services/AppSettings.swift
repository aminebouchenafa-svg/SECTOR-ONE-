import Foundation
import Observation

/// Moteur d'analyse choisi par l'utilisateur.
enum AnalysisEngineChoice: String, CaseIterable, Identifiable {
    case rules = "rules"                 // analyse locale déterministe, toujours disponible
    case appleOnDevice = "apple"         // Apple Foundation Models (sur l'appareil, iOS 26+)
    case claude = "claude"               // API Claude (externe, consentement requis)

    var id: String { rawValue }
    var label: String {
        switch self {
        case .rules: return "Analyse locale (règles)"
        case .appleOnDevice: return "Apple Intelligence (sur l'appareil)"
        case .claude: return "API Claude (externe)"
        }
    }
    var isExternal: Bool { self == .claude }
}

/// Réglages de l'application (UserDefaults). Aucune donnée confidentielle ici :
/// la clé API est dans le Trousseau (Keychain).
@Observable
final class AppSettings {
    static let shared = AppSettings()
    private let defaults = UserDefaults.standard

    var engine: AnalysisEngineChoice {
        didSet { defaults.set(engine.rawValue, forKey: "engine") }
    }
    /// Consentement explicite à l'envoi des transcriptions vers un service IA externe.
    var externalAIConsent: Bool {
        didSet { defaults.set(externalAIConsent, forKey: "externalAIConsent") }
    }
    /// Pseudonymisation des noms et matricules avant envoi externe.
    var anonymizeExternal: Bool {
        didSet { defaults.set(anonymizeExternal, forKey: "anonymizeExternal") }
    }
    /// Autorise la reconnaissance vocale Apple en ligne si la reconnaissance sur l'appareil n'est pas disponible.
    /// Désactivé par défaut : l'audio ne quitte pas l'appareil.
    var allowServerSpeechRecognition: Bool {
        didSet { defaults.set(allowServerSpeechRecognition, forKey: "allowServerSpeech") }
    }
    var autoAnalyzeAfterRecording: Bool {
        didSet { defaults.set(autoAnalyzeAfterRecording, forKey: "autoAnalyze") }
    }
    var claudeModel: String {
        didSet { defaults.set(claudeModel, forKey: "claudeModel") }
    }
    var biometricLockEnabled: Bool {
        didSet { defaults.set(biometricLockEnabled, forKey: "biometricLock") }
    }
    /// Délai de verrouillage automatique en secondes après passage en arrière-plan (0 = immédiat).
    var autoLockDelay: Int {
        didSet { defaults.set(autoLockDelay, forKey: "autoLockDelay") }
    }
    var appearance: String {
        didSet { defaults.set(appearance, forKey: "appearance") }
    }
    var hapticsEnabled: Bool {
        didSet { defaults.set(hapticsEnabled, forKey: "haptics") }
    }
    var showDemoData: Bool {
        didSet { defaults.set(showDemoData, forKey: "showDemoData") }
    }

    private init() {
        engine = AnalysisEngineChoice(rawValue: defaults.string(forKey: "engine") ?? "") ?? .rules
        externalAIConsent = defaults.bool(forKey: "externalAIConsent")
        anonymizeExternal = defaults.object(forKey: "anonymizeExternal") as? Bool ?? true
        allowServerSpeechRecognition = defaults.bool(forKey: "allowServerSpeech")
        autoAnalyzeAfterRecording = defaults.object(forKey: "autoAnalyze") as? Bool ?? true
        claudeModel = defaults.string(forKey: "claudeModel") ?? "claude-opus-5-5"
        biometricLockEnabled = defaults.bool(forKey: "biometricLock")
        autoLockDelay = defaults.object(forKey: "autoLockDelay") as? Int ?? 60
        appearance = defaults.string(forKey: "appearance") ?? "system"
        hapticsEnabled = defaults.object(forKey: "haptics") as? Bool ?? true
        showDemoData = defaults.bool(forKey: "showDemoData")
    }

    /// Un moteur externe n'est utilisé que si le consentement est donné.
    var externalTransmissionAllowed: Bool { engine.isExternal && externalAIConsent }
}
