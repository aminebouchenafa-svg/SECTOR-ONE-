import Foundation
import AVFoundation
import Speech
import Observation

/// Enregistrement vocal VOLONTAIRE uniquement (§2) : le micro n'est activé
/// que par `start()`, appelé depuis un geste de l'utilisateur. Aucune écoute
/// continue, aucun lien avec les appels téléphoniques.
///
/// L'audio est écrit en continu dans un fichier CAF (AAC) au fil de l'eau :
/// en cas d'interruption ou d'arrêt brutal, la partie déjà enregistrée reste
/// sur le disque et est récupérée au lancement suivant (`RecoveryService`).
@MainActor
@Observable
final class AudioRecorderService {
    enum State: Equatable { case idle, recording, paused, finished }
    enum RecorderError: LocalizedError {
        case permissionDenied, noInput, engine(String)
        var errorDescription: String? {
            switch self {
            case .permissionDenied: return "L'accès au microphone n'est pas autorisé. Activez-le dans Réglages › Confidentialité › Micro."
            case .noInput: return "Aucune entrée audio disponible."
            case .engine(let s): return "Impossible de démarrer l'enregistrement : \(s)"
            }
        }
    }

    private(set) var state: State = .idle
    private(set) var elapsed: TimeInterval = 0
    private(set) var levels: [Float] = Array(repeating: 0, count: 48)
    private(set) var liveTranscript: String = ""
    private(set) var liveTranscriptionActive = false
    var interruptionNote: String?

    private let engine = AVAudioEngine()
    private var sink: TapSink?
    private var fileURL: URL?
    private var segmentStart: Date?
    private var accumulated: TimeInterval = 0
    private var timer: Timer?
    private var observers: [NSObjectProtocol] = []

    static func requestPermission() async -> Bool {
        await AVAudioApplication.requestRecordPermission()
    }

    static var permissionGranted: Bool { AVAudioApplication.shared.recordPermission == .granted }

    /// Démarre un enregistrement dans `fileName` (dans le dossier protégé Recordings).
    func start(fileName: String, contextualStrings: [String], allowServerSpeech: Bool) throws {
        guard Self.permissionGranted else { throw RecorderError.permissionDenied }
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.record, mode: .default, options: [])
            try session.setActive(true)
        } catch { throw RecorderError.engine(error.localizedDescription) }
        #endif

        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw RecorderError.noInput }

        let url = AppPaths.recordingURL(fileName)
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: format.sampleRate,
            AVNumberOfChannelsKey: format.channelCount,
            AVEncoderBitRateKey: 64_000
        ]
        let file: AVAudioFile
        do {
            file = try AVAudioFile(forWriting: url, settings: settings, commonFormat: .pcmFormatFloat32, interleaved: false)
        } catch { throw RecorderError.engine(error.localizedDescription) }
        #if os(iOS)
        try? FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: url.path)
        #endif

        let live = LiveTranscriber(contextualStrings: contextualStrings, allowServer: allowServerSpeech) { [weak self] text in
            Task { @MainActor in self?.liveTranscript = text }
        }
        liveTranscriptionActive = live.isActive
        let sink = TapSink(file: file, live: live) { [weak self] level in
            Task { @MainActor in self?.push(level: level) }
        }
        self.sink = sink
        input.installTap(onBus: 0, bufferSize: 4096, format: format) { buffer, _ in
            sink.consume(buffer)
        }
        engine.prepare()
        do { try engine.start() } catch {
            input.removeTap(onBus: 0)
            throw RecorderError.engine(error.localizedDescription)
        }
        fileURL = url
        accumulated = 0
        elapsed = 0
        liveTranscript = ""
        interruptionNote = nil
        segmentStart = Date()
        state = .recording
        startTimer()
        observeInterruptions()
    }

    func pause() {
        guard state == .recording else { return }
        engine.pause()
        accumulated += Date().timeIntervalSince(segmentStart ?? Date())
        segmentStart = nil
        state = .paused
    }

    func resume() throws {
        guard state == .paused else { return }
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(true)
        #endif
        do { try engine.start() } catch { throw RecorderError.engine(error.localizedDescription) }
        segmentStart = Date()
        interruptionNote = nil
        state = .recording
    }

    /// Arrête et finalise le fichier. Renvoie la durée enregistrée.
    @discardableResult
    func stop() -> TimeInterval {
        if state == .recording { accumulated += Date().timeIntervalSince(segmentStart ?? Date()) }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        sink?.finish()
        sink = nil // libère AVAudioFile → en-tête finalisé
        timer?.invalidate()
        timer = nil
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
        observers = []
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        #endif
        elapsed = accumulated
        state = .finished
        return accumulated
    }

    /// Annulation explicite par l'utilisateur : supprime le fichier en cours.
    func cancel() {
        stop()
        if let url = fileURL { try? FileManager.default.removeItem(at: url) }
        fileURL = nil
        state = .idle
    }

    func reset() {
        state = .idle
        elapsed = 0
        levels = Array(repeating: 0, count: levels.count)
        liveTranscript = ""
    }

    private func push(level: Float) {
        levels.removeFirst()
        levels.append(level)
    }

    private func startTimer() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                let running = self.segmentStart.map { Date().timeIntervalSince($0) } ?? 0
                self.elapsed = self.accumulated + running
            }
        }
    }

    private func observeInterruptions() {
        #if os(iOS)
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
            Task { @MainActor in
                guard let self else { return }
                if type == .began {
                    self.pause()
                    self.interruptionNote = "Enregistrement interrompu par le système. L'audio déjà enregistré est conservé ; touchez Reprendre pour continuer."
                }
            }
        })
        observers.append(center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.interruptionNote = "Les services audio ont été réinitialisés : enregistrement arrêté et conservé."
                self.stop()
            }
        })
        #endif
    }
}

/// Reçoit les tampons audio sur le fil temps réel : écriture disque, niveau, transcription live.
private final class TapSink: @unchecked Sendable {
    private var file: AVAudioFile?
    private let live: LiveTranscriber
    private let onLevel: (Float) -> Void
    private var counter = 0

    init(file: AVAudioFile, live: LiveTranscriber, onLevel: @escaping (Float) -> Void) {
        self.file = file
        self.live = live
        self.onLevel = onLevel
    }

    func consume(_ buffer: AVAudioPCMBuffer) {
        try? file?.write(from: buffer)
        live.append(buffer)
        counter += 1
        guard counter % 2 == 0, let data = buffer.floatChannelData?[0] else { return }
        let n = Int(buffer.frameLength)
        guard n > 0 else { return }
        var sum: Float = 0
        for i in 0..<n { sum += data[i] * data[i] }
        let rms = sqrt(sum / Float(n))
        let db = 20 * log10(max(rms, 0.000_01))
        onLevel(max(0, min(1, (db + 50) / 50)))
    }

    func finish() {
        live.finish()
        file = nil
    }
}

/// Transcription en direct « si disponible » : uniquement sur l'appareil,
/// sauf autorisation explicite de la reconnaissance Apple en ligne.
/// La transcription de référence est refaite sur le fichier complet.
final class LiveTranscriber: @unchecked Sendable {
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private(set) var isActive = false

    init(contextualStrings: [String], allowServer: Bool, onText: @escaping (String) -> Void) {
        guard SFSpeechRecognizer.authorizationStatus() == .authorized,
              let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "fr-FR")), recognizer.isAvailable else { return }
        let onDevice = recognizer.supportsOnDeviceRecognition
        guard onDevice || allowServer else { return }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.requiresOnDeviceRecognition = onDevice
        request.addsPunctuation = true
        request.taskHint = .dictation
        request.contextualStrings = Array(contextualStrings.prefix(100))
        self.request = request
        task = recognizer.recognitionTask(with: request) { result, _ in
            if let result { onText(result.bestTranscription.formattedString) }
        }
        isActive = true
    }

    func append(_ buffer: AVAudioPCMBuffer) { request?.append(buffer) }

    func finish() {
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
    }
}
