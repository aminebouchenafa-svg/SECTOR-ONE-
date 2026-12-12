import SwiftUI
import SwiftData
import AVFoundation
import SectorOneCore

struct MemoRow: View {
    let memo: Memo
    var body: some View {
        HStack(spacing: DS.Spacing.m) {
            Image(systemName: memo.sourceType == .voice ? "waveform" : "note.text")
                .foregroundStyle(DS.Palette.cyan)
                .frame(width: 32, height: 32)
                .background(DS.Palette.cyan.opacity(0.12), in: RoundedRectangle(cornerRadius: DS.Radius.s))
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text(memo.displayTitle).font(.subheadline.weight(.semibold)).lineLimit(1).foregroundStyle(DS.Palette.textPrimary)
                    if memo.isDemo { DemoBadge() }
                }
                Text("\(memo.createdAt.dayTimeFrench)\(memo.audioDuration > 0 ? " · \(memo.audioDuration.clockString)" : "")")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer()
            StatusBadge(style: memo.processingStatus.style, compact: true)
        }
        .contentShape(Rectangle())
        .pointerHover()
    }
}

struct MemoListView: View {
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]
    @Environment(AppState.self) private var appState

    var body: some View {
        List {
            if memos.isEmpty {
                EmptyStateView(icon: "waveform", title: "Aucun mémo", message: "Touchez le micro pour enregistrer votre premier mémo.",
                               actionTitle: "Nouveau mémo") { appState.startRecording() }
                    .listRowBackground(Color.clear)
            }
            ForEach(memos) { memo in
                NavigationLink { MemoDetailView(memo: memo) } label: { MemoRow(memo: memo) }
            }
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Mémos vocaux")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { appState.startRecording() } label: { Image(systemName: "mic.fill") }.accessibilityLabel("Nouveau mémo")
            }
        }
    }
}

/// Boîte de réception (§11 N) : mémos non analysés, non classés ou à valider.
struct InboxView: View {
    @Query(sort: \Memo.createdAt, order: .reverse) private var memos: [Memo]
    private var pending: [Memo] { memos.filter { $0.processingStatus.needsAttention } }

    var body: some View {
        List {
            if pending.isEmpty {
                EmptyStateView(icon: "tray", title: "Boîte de réception vide", message: "Tous les mémos ont été traités.")
                    .listRowBackground(Color.clear)
            }
            ForEach(pending) { memo in
                NavigationLink { MemoDetailView(memo: memo) } label: { MemoRow(memo: memo) }
            }
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Boîte de réception")
    }
}

@MainActor
@Observable
final class AudioPlayerModel: NSObject, AVAudioPlayerDelegate {
    var isPlaying = false
    var progress: Double = 0
    var duration: Double = 0
    var error: String?
    private var player: AVAudioPlayer?
    private var timer: Timer?

    func load(_ url: URL) {
        guard player == nil else { return }
        do {
            player = try AVAudioPlayer(contentsOf: url)
            player?.delegate = self
            duration = player?.duration ?? 0
        } catch {
            self.error = "Lecture impossible : le fichier audio est peut-être incomplet (\(error.localizedDescription))."
        }
    }

    func toggle() {
        guard let player else { return }
        if player.isPlaying {
            player.pause(); isPlaying = false; timer?.invalidate()
        } else {
            #if os(iOS)
            try? AVAudioSession.sharedInstance().setCategory(.playback)
            try? AVAudioSession.sharedInstance().setActive(true)
            #endif
            player.play(); isPlaying = true
            timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
                Task { @MainActor in
                    guard let self, let p = self.player else { return }
                    self.progress = p.duration > 0 ? p.currentTime / p.duration : 0
                }
            }
        }
    }

    func seek(_ fraction: Double) {
        guard let player else { return }
        player.currentTime = fraction * player.duration
        progress = fraction
    }

    func stop() { player?.stop(); isPlaying = false; timer?.invalidate() }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in self.isPlaying = false; self.progress = 0; self.timer?.invalidate() }
    }
}

struct MemoDetailView: View {
    @Bindable var memo: Memo
    var isPostRecording = false
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState
    @Environment(AppSettings.self) private var settings
    @State private var player = AudioPlayerModel()
    @State private var editingTranscript = false
    @State private var transcriptDraft = ""
    @State private var showReview = false
    @State private var confirmDelete = false
    @State private var showRaw = false

    private var processor: MemoProcessor { MemoProcessor.shared }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                header
                if memo.audioFileName != nil { playerCard }
                if let error = memo.processingError {
                    InfoBanner(icon: "info.circle", text: error)
                }
                if memo.wasInterrupted {
                    InfoBanner(icon: "exclamationmark.triangle", text: "Cet enregistrement a été interrompu. La partie enregistrée a été conservée.")
                }
                actionsCard
                transcriptCard
                if !memo.summary.isEmpty {
                    VStack(alignment: .leading, spacing: DS.Spacing.s) {
                        SectionHeader("Résumé des sujets détectés", icon: "list.bullet.rectangle")
                        Text(memo.summary).font(.subheadline).foregroundStyle(DS.Palette.textPrimary)
                        if let engine = memo.analysisEngine {
                            Text("Source : \(engine)").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                        }
                    }.card()
                }
                if let cases = memo.cases, !cases.isEmpty {
                    VStack(alignment: .leading, spacing: DS.Spacing.s) {
                        SectionHeader("Dossiers liés", icon: "folder")
                        ForEach(cases) { c in
                            NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) }.buttonStyle(.plain)
                        }
                    }.card()
                }
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 820)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle(memo.displayTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if isPostRecording {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Terminé") { appState.showRecorder = false }
                }
            }
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Conserver sans analyse", systemImage: "archivebox") {
                        memo.processingStatus = .keptWithoutAnalysis
                        try? context.save()
                    }
                    Button("Supprimer le mémo", systemImage: "trash", role: .destructive) { confirmDelete = true }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .confirmationDialog("Supprimer ce mémo ?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Supprimer définitivement", role: .destructive) { deleteMemo() }
        } message: {
            Text("L'audio original et la transcription seront supprimés. Les dossiers créés à partir de ce mémo sont conservés.")
        }
        .sheet(isPresented: $showReview) {
            if let result = memo.pendingAnalysis {
                NavigationStack { AnalysisReviewView(memo: memo, draft: ReviewDraft(result: result)) }
            }
        }
        .onAppear {
            if let name = memo.audioFileName { player.load(AppPaths.recordingURL(name)) }
        }
        .onDisappear { player.stop() }
    }

    private var header: some View {
        HStack {
            StatusBadge(style: memo.processingStatus.style)
            if memo.isDemo { DemoBadge() }
            Spacer()
            Text(memo.createdAt.dayTimeFrench).font(.caption).foregroundStyle(DS.Palette.textSecondary)
        }
    }

    private var playerCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            HStack(spacing: DS.Spacing.m) {
                Button { player.toggle() } label: {
                    Image(systemName: player.isPlaying ? "pause.circle.fill" : "play.circle.fill")
                        .font(.system(size: 44))
                        .foregroundStyle(DS.Palette.accent)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(player.isPlaying ? "Pause" : "Réécouter le mémo")
                VStack(alignment: .leading) {
                    Slider(value: Binding(get: { player.progress }, set: { player.seek($0) }))
                    Text("Audio original · \((player.duration > 0 ? player.duration : memo.audioDuration).clockString)")
                        .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                }
            }
            if let error = player.error { Text(error).font(.caption).foregroundStyle(DS.Palette.urgent) }
        }
        .card()
    }

    @ViewBuilder private var actionsCard: some View {
        let busy = processor.isBusy(memo)
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            if busy {
                HStack { ProgressView(); Text(memo.processingStatus.label).font(.subheadline) }
            }
            switch memo.processingStatus {
            case .awaitingValidation:
                Button { showReview = true } label: {
                    Label("Valider l'analyse (\(memo.pendingAnalysis?.items.count ?? 0) dossier(s) proposé(s))", systemImage: "checkmark.rectangle.stack")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            default:
                EmptyView()
            }
            HStack {
                if memo.audioFileName != nil {
                    Button { Task { await processor.transcribe(memo, context: context) } } label: {
                        Label(memo.rawTranscript.isEmpty ? "Transcrire" : "Retranscrire", systemImage: "text.bubble")
                    }
                    .buttonStyle(.bordered)
                    .disabled(busy)
                }
                if !memo.bestTranscript.isEmpty {
                    Button { Task { await processor.runAnalysis(memo, context: context) } } label: {
                        Label(memo.pendingAnalysis == nil ? "Analyser" : "Relancer l'analyse", systemImage: "sparkles")
                    }
                    .buttonStyle(.bordered)
                    .disabled(busy)
                    if settings.engine != .rules {
                        Button { Task { await processor.runAnalysis(memo, context: context, forceLocal: true) } } label: {
                            Label("Analyse locale", systemImage: "cpu")
                        }
                        .buttonStyle(.bordered)
                        .disabled(busy)
                    }
                }
            }
            .font(.subheadline)
            Text("Moteur : \(settings.engine == .claude && !settings.externalAIConsent ? AnalysisEngineChoice.rules.label + " (consentement externe non donné)" : settings.engine.label)")
                .font(.caption).foregroundStyle(DS.Palette.textSecondary)
        }
        .card()
    }

    private var transcriptCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader(showRaw ? "Transcription brute" : "Transcription", icon: "text.alignleft", trailing: AnyView(
                HStack {
                    if !memo.rawTranscript.isEmpty && memo.rawTranscript != memo.correctedTranscript {
                        Button(showRaw ? "Corrigée" : "Brute") { showRaw.toggle() }.font(.caption)
                    }
                    Button(editingTranscript ? "Enregistrer" : "Modifier") {
                        if editingTranscript {
                            memo.correctedTranscript = transcriptDraft
                            if memo.rawTranscript.isEmpty { memo.rawTranscript = transcriptDraft }
                            if memo.processingStatus == .transcriptionFailed || memo.processingStatus == .pendingTranscription || memo.processingStatus == .recorded {
                                memo.processingStatus = .transcribed
                            }
                            ActivityLogger.log(context, entityID: memo.id, type: "memo", action: "correction manuelle de la transcription")
                            try? context.save()
                        } else {
                            transcriptDraft = memo.bestTranscript
                        }
                        editingTranscript.toggle()
                    }.font(.caption)
                }))
            if editingTranscript {
                TextEditor(text: $transcriptDraft)
                    .frame(minHeight: 160)
                    .scrollContentBackground(.hidden)
                    .padding(DS.Spacing.s)
                    .background(DS.Palette.backgroundSecondary, in: RoundedRectangle(cornerRadius: DS.Radius.m))
            } else {
                let text = showRaw ? memo.rawTranscript : memo.bestTranscript
                Text(text.isEmpty ? "Pas encore de transcription. Vous pouvez la saisir manuellement avec « Modifier »." : text)
                    .font(.body)
                    .foregroundStyle(text.isEmpty ? DS.Palette.textSecondary : DS.Palette.textPrimary)
                    .textSelection(.enabled)
            }
        }
        .card()
    }

    private func deleteMemo() {
        player.stop()
        if let name = memo.audioFileName { try? FileManager.default.removeItem(at: AppPaths.recordingURL(name)) }
        context.delete(memo)
        try? context.save()
        if isPostRecording { appState.showRecorder = false } else { dismiss() }
    }
}
