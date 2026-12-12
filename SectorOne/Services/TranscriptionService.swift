import Foundation
import Speech

/// Transcription d'un fichier audio avec le framework Speech d'Apple.
/// Par défaut : reconnaissance SUR L'APPAREIL uniquement. Si elle n'est pas
/// disponible pour le français et que l'utilisateur n'a pas autorisé la
/// reconnaissance en ligne, le mémo reste en file d'attente (rien n'est perdu).
enum TranscriptionService {
    enum TranscriptionError: LocalizedError {
        case notAuthorized
        case recognizerUnavailable
        case onDeviceUnavailable
        case emptyResult
        case failed(String)

        var errorDescription: String? {
            switch self {
            case .notAuthorized: return "La reconnaissance vocale n'est pas autorisée (Réglages › Confidentialité › Reconnaissance vocale)."
            case .recognizerUnavailable: return "La reconnaissance vocale est momentanément indisponible."
            case .onDeviceUnavailable: return "La reconnaissance sur l'appareil n'est pas disponible pour le français sur cet appareil. Autorisez la reconnaissance Apple en ligne dans Réglages › Confidentialité, ou saisissez le texte manuellement."
            case .emptyResult: return "Aucune parole détectée dans l'enregistrement."
            case .failed(let s): return "Échec de la transcription : \(s)"
            }
        }

        /// Erreur temporaire → le mémo reste en file d'attente.
        var isRetryable: Bool {
            switch self {
            case .recognizerUnavailable, .failed: return true
            default: return false
            }
        }
    }

    static func requestAuthorization() async -> SFSpeechRecognizerAuthorizationStatus {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
    }

    static var onDeviceSupported: Bool {
        SFSpeechRecognizer(locale: Locale(identifier: "fr-FR"))?.supportsOnDeviceRecognition ?? false
    }

    static func transcribe(fileURL: URL, contextualStrings: [String], allowServer: Bool,
                           locale: Locale = Locale(identifier: "fr-FR")) async throws -> String {
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined { _ = await requestAuthorization() }
        guard SFSpeechRecognizer.authorizationStatus() == .authorized else { throw TranscriptionError.notAuthorized }
        guard let recognizer = SFSpeechRecognizer(locale: locale), recognizer.isAvailable else {
            throw TranscriptionError.recognizerUnavailable
        }
        let request = SFSpeechURLRecognitionRequest(url: fileURL)
        if recognizer.supportsOnDeviceRecognition {
            request.requiresOnDeviceRecognition = true
        } else if allowServer {
            request.requiresOnDeviceRecognition = false
        } else {
            throw TranscriptionError.onDeviceUnavailable
        }
        request.shouldReportPartialResults = false
        request.addsPunctuation = true
        request.taskHint = .dictation
        request.contextualStrings = Array(contextualStrings.prefix(100))

        let text: String = try await withCheckedThrowingContinuation { continuation in
            let resumed = ResumeOnce()
            recognizer.recognitionTask(with: request) { result, error in
                if let result, result.isFinal {
                    if resumed.claim() { continuation.resume(returning: result.bestTranscription.formattedString) }
                } else if let error {
                    if resumed.claim() { continuation.resume(throwing: TranscriptionError.failed(error.localizedDescription)) }
                }
            }
        }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw TranscriptionError.emptyResult }
        return trimmed
    }
}

final class ResumeOnce: @unchecked Sendable {
    private let lock = NSLock()
    private var done = false
    func claim() -> Bool {
        lock.lock(); defer { lock.unlock() }
        if done { return false }
        done = true
        return true
    }
}
