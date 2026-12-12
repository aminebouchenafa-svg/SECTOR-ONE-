import Foundation
import SwiftData
import Observation
import SectorOneCore

/// Chaîne de traitement d'un mémo (§8) :
/// enregistrement → sauvegarde → transcription → correction → analyse →
/// validation de schéma → présentation → VALIDATION UTILISATEUR → création.
/// Chaque étape enregistre son état : une erreur n'empêche jamais l'accès
/// au mémo ni à l'audio original, et le traitement peut être relancé.
@MainActor
@Observable
final class MemoProcessor {
    static let shared = MemoProcessor()
    private(set) var busyMemoIDs: Set<UUID> = []

    func isBusy(_ memo: Memo) -> Bool { busyMemoIDs.contains(memo.id) }

    /// Traitement complet à partir de l'état actuel du mémo.
    func process(_ memo: Memo, context: ModelContext, analyze: Bool = true) async {
        guard !busyMemoIDs.contains(memo.id) else { return }
        busyMemoIDs.insert(memo.id)
        defer { busyMemoIDs.remove(memo.id) }

        if memo.sourceType == .voice, memo.rawTranscript.isEmpty, memo.audioFileName != nil {
            await transcribe(memo, context: context)
        }
        guard !memo.bestTranscript.isEmpty else { return }
        if analyze && AppSettings.shared.autoAnalyzeAfterRecording || analyze && memo.processingStatus == .pendingAnalysis {
            await runAnalysis(memo, context: context)
        }
    }

    func transcribe(_ memo: Memo, context: ModelContext) async {
        guard let name = memo.audioFileName else { return }
        memo.processingStatus = .transcribing
        try? context.save()
        do {
            let text = try await TranscriptionService.transcribe(fileURL: AppPaths.recordingURL(name),
                                                                 contextualStrings: dictionaryTerms(context),
                                                                 allowServer: AppSettings.shared.allowServerSpeechRecognition)
            memo.rawTranscript = text
            // Correction linguistique déterministe (variantes du dictionnaire), sans modification du sens.
            memo.correctedTranscript = AviationDictionary.correct(text, variants: dictionaryVariants(context))
            memo.processingStatus = .transcribed
            memo.processingError = nil
            ActivityLogger.log(context, entityID: memo.id, type: "memo", action: "transcription")
        } catch let error as TranscriptionService.TranscriptionError {
            memo.processingStatus = error.isRetryable ? .pendingTranscription : .transcriptionFailed
            memo.processingError = error.errorDescription
        } catch {
            memo.processingStatus = .pendingTranscription
            memo.processingError = error.localizedDescription
        }
        try? context.save()
    }

    /// Analyse (ou mise en file d'attente). Ne crée RIEN : stocke une proposition à valider.
    func runAnalysis(_ memo: Memo, context: ModelContext, forceLocal: Bool = false) async {
        let transcript = memo.bestTranscript
        guard !transcript.isEmpty else { return }
        let settings = AppSettings.shared

        var engine: LanguageModelEngine?
        if !forceLocal {
            switch EngineFactory.select(settings: settings, isOnline: NetworkMonitor.shared.isOnline) {
            case .engine(let e): engine = e
            case .waitForNetwork(let message):
                memo.processingStatus = .pendingAnalysis
                memo.processingError = message
                try? context.save()
                return
            }
        }

        memo.processingStatus = .analyzing
        try? context.save()

        let profile = context.profile
        let request = AnalysisRequest(transcript: transcript, memoCreatedAt: memo.createdAt, timeZone: profile.timeZone,
                                      categories: activeCategoryDefinitions(context), existingCases: caseSnapshots(context),
                                      dictionaryTerms: dictionaryTerms(context), knownPeople: knownPeople(context),
                                      evaluationFlightsTotal: profile.evaluationFlightsTotal)
        let outcome = await AnalysisPipeline(engine: engine, anonymizeExternal: settings.anonymizeExternal).run(request)

        memo.pendingAnalysis = outcome.result
        memo.analysisEngine = outcome.engineDisplayName
        memo.processingError = outcome.fallbackReason
        if memo.title.isEmpty { memo.title = outcome.result.memoTitle }
        memo.summary = outcome.result.summary
        memo.processingStatus = outcome.result.items.isEmpty ? .transcribed : .awaitingValidation
        ActivityLogger.log(context, entityID: memo.id, type: "memo", action: "analyse", to: outcome.engineDisplayName)
        try? context.save()
    }

    /// Reprise de la file d'attente (au lancement, au retour de connexion).
    func processQueue(context: ModelContext) async {
        let pending = [MemoProcessingStatus.pendingTranscription.rawValue, MemoProcessingStatus.pendingAnalysis.rawValue,
                       MemoProcessingStatus.transcribing.rawValue, MemoProcessingStatus.analyzing.rawValue]
        let descriptor = FetchDescriptor<Memo>(sortBy: [SortDescriptor(\.createdAt)])
        let memos = ((try? context.fetch(descriptor)) ?? []).filter { pending.contains($0.processingStatusRaw) }
        for memo in memos {
            if memo.processingStatus == .transcribing { memo.processingStatus = .pendingTranscription }
            if memo.processingStatus == .analyzing { memo.processingStatus = .pendingAnalysis }
            await process(memo, context: context, analyze: true)
        }
    }

    // MARK: - Contexte d'analyse

    func activeCategoryDefinitions(_ context: ModelContext) -> [CategoryDefinition] {
        context.rootCategories().filter(\.isActive).map { cat in
            let base = CategoryCatalog.definition(for: cat.code)
            return CategoryDefinition(code: cat.code, name: cat.name, colorHex: cat.colorHex, icon: cat.icon,
                                      subcategories: cat.subcategoryList.map(\.name), keywords: base?.keywords ?? [:])
        }
    }

    func caseSnapshots(_ context: ModelContext) -> [CaseSnapshot] {
        let descriptor = FetchDescriptor<TrainingCase>(sortBy: [SortDescriptor(\.updatedAt, order: .reverse)])
        return ((try? context.fetch(descriptor)) ?? []).filter { $0.status.isOpen }.prefix(80).map {
            CaseSnapshot(id: $0.id.uuidString, title: $0.title, category: $0.category?.code ?? CategoryCode.general,
                         people: $0.peopleNames, status: $0.status)
        }
    }

    func dictionaryTerms(_ context: ModelContext) -> [String] {
        let terms = ((try? context.fetch(FetchDescriptor<DictionaryTerm>())) ?? []).map(\.term)
        return terms + knownPeople(context)
    }

    func dictionaryVariants(_ context: ModelContext) -> [String: String] {
        var map: [String: String] = [:]
        for term in (try? context.fetch(FetchDescriptor<DictionaryTerm>())) ?? [] {
            for v in term.variantList { map[v] = term.term }
        }
        return map
    }

    func knownPeople(_ context: ModelContext) -> [String] {
        ((try? context.fetch(FetchDescriptor<Person>())) ?? []).map(\.lastName).filter { !$0.isEmpty }
    }
}

/// Récupère les enregistrements orphelins (application fermée pendant un enregistrement).
enum RecoveryService {
    @MainActor
    static func recoverOrphanRecordings(context: ModelContext) {
        let fm = FileManager.default
        guard let files = try? fm.contentsOfDirectory(at: AppPaths.recordings, includingPropertiesForKeys: [.creationDateKey]) else { return }
        let referenced = Set(((try? context.fetch(FetchDescriptor<Memo>())) ?? []).compactMap(\.audioFileName))
        for url in files where !referenced.contains(url.lastPathComponent) {
            let size = (try? fm.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
            guard size > 0 else { continue }
            let created = (try? url.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? Date()
            let memo = Memo(sourceType: .voice, createdAt: created)
            memo.audioFileName = url.lastPathComponent
            memo.wasInterrupted = true
            memo.title = "Enregistrement récupéré"
            memo.processingStatus = .pendingTranscription
            context.insert(memo)
        }
        // Mémos dont l'enregistrement a été interrompu avant l'arrêt : on les rend traitables.
        let recording = ((try? context.fetch(FetchDescriptor<Memo>())) ?? []).filter { $0.processingStatus == .recorded && $0.audioFileName != nil }
        for memo in recording where !RecordingSession.isActive(memo.id) {
            memo.wasInterrupted = memo.audioDuration == 0
            memo.processingStatus = .pendingTranscription
        }
        try? context.save()
    }
}

/// Identifie le mémo en cours d'enregistrement (pour ne pas le « récupérer » par erreur).
@MainActor
enum RecordingSession {
    static var activeMemoID: UUID?
    static func isActive(_ id: UUID) -> Bool { activeMemoID == id }
}
