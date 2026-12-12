import SwiftUI
import SwiftData
import SectorOneCore

/// Écran d'enregistrement (§8). L'enregistrement démarre dès l'ouverture —
/// ouverture qui résulte toujours d'un geste volontaire (bouton micro,
/// widget, raccourci). Aucun formulaire préalable.
struct RecordingView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppSettings.self) private var settings
    @State private var recorder = AudioRecorderService()
    @State private var memo: Memo?
    @State private var errorMessage: String?
    @State private var confirmCancel = false
    @State private var finishedMemo: Memo?

    var body: some View {
        NavigationStack {
            VStack(spacing: DS.Spacing.xl) {
                Spacer(minLength: DS.Spacing.l)
                SectorOneLogo(size: 64)
                statusHeader
                WaveformView(levels: recorder.levels, color: recorder.state == .paused ? DS.Palette.archived : DS.Palette.cyan)
                    .padding(.horizontal)
                Text(recorder.elapsed.clockString)
                    .font(.system(size: 56, weight: .light, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(DS.Palette.textPrimary)
                    .accessibilityLabel("Durée \(Int(recorder.elapsed)) secondes")

                if let note = recorder.interruptionNote {
                    InfoBanner(icon: "exclamationmark.triangle", text: note).padding(.horizontal)
                }
                if let errorMessage {
                    InfoBanner(icon: "mic.slash", text: errorMessage, color: DS.Palette.urgent).padding(.horizontal)
                }

                liveTranscript
                Spacer()
                controls
            }
            .padding(.bottom, DS.Spacing.xl)
            .screenBackground()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler", role: .destructive) {
                        if recorder.state == .recording || recorder.state == .paused { confirmCancel = true } else { dismiss() }
                    }
                }
            }
            .confirmationDialog("Supprimer cet enregistrement ?", isPresented: $confirmCancel, titleVisibility: .visible) {
                Button("Supprimer l'enregistrement", role: .destructive) { cancelRecording() }
                Button("Continuer l'enregistrement", role: .cancel) {}
            } message: {
                Text("L'audio enregistré sera définitivement supprimé.")
            }
            .navigationDestination(item: $finishedMemo) { memo in
                MemoDetailView(memo: memo, isPostRecording: true)
            }
        }
        .task { await begin() }
        .interactiveDismissDisabled(recorder.state == .recording || recorder.state == .paused)
    }

    private var statusHeader: some View {
        VStack(spacing: DS.Spacing.s) {
            HStack(spacing: DS.Spacing.s) {
                Circle().fill(recorder.state == .recording ? DS.Palette.urgent : DS.Palette.archived).frame(width: 10, height: 10)
                Text(recorder.state == .recording ? "Enregistrement en cours" : recorder.state == .paused ? "En pause" : "Préparation…")
                    .font(.headline)
                    .foregroundStyle(DS.Palette.textPrimary)
            }
            Text("Parlez librement. Vous pouvez enchaîner plusieurs sujets.")
                .font(.subheadline)
                .foregroundStyle(DS.Palette.textSecondary)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var liveTranscript: some View {
        if recorder.liveTranscriptionActive {
            ScrollView {
                Text(recorder.liveTranscript.isEmpty ? "Transcription en direct…" : recorder.liveTranscript)
                    .font(.body)
                    .foregroundStyle(recorder.liveTranscript.isEmpty ? DS.Palette.textSecondary : DS.Palette.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxHeight: 180)
            .card()
            .padding(.horizontal)
        } else if recorder.state != .idle {
            Text("La transcription sera réalisée à la fin de l'enregistrement.")
                .font(.footnote)
                .foregroundStyle(DS.Palette.textSecondary)
        }
    }

    private var controls: some View {
        HStack(spacing: DS.Spacing.xxl) {
            Button {
                if recorder.state == .recording { recorder.pause() } else { try? recorder.resume() }
                Haptics.tap()
            } label: {
                Image(systemName: recorder.state == .paused ? "play.fill" : "pause.fill")
                    .font(.title)
                    .frame(width: 64, height: 64)
                    .background(DS.Palette.card, in: Circle())
                    .overlay(Circle().strokeBorder(DS.Palette.border))
            }
            .accessibilityLabel(recorder.state == .paused ? "Reprendre" : "Pause")
            .disabled(recorder.state != .recording && recorder.state != .paused)

            Button {
                finish()
            } label: {
                Image(systemName: "stop.fill")
                    .font(.system(size: 30, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 84, height: 84)
                    .background(DS.Palette.urgent, in: Circle())
                    .shadow(color: DS.Palette.urgent.opacity(0.35), radius: 12, y: 6)
            }
            .accessibilityLabel("Arrêter et enregistrer")
            .disabled(recorder.state != .recording && recorder.state != .paused)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Actions

    private func begin() async {
        guard memo == nil else { return }
        var granted = AudioRecorderService.permissionGranted
        if !granted { granted = await AudioRecorderService.requestPermission() }
        guard granted else {
            errorMessage = AudioRecorderService.RecorderError.permissionDenied.errorDescription
            return
        }
        if TranscriptionService.onDeviceSupported || settings.allowServerSpeechRecognition {
            _ = await TranscriptionService.requestAuthorization()
        }
        // Le mémo est créé AVANT l'enregistrement : en cas d'arrêt brutal, l'audio reste rattaché.
        let newMemo = Memo(sourceType: .voice)
        let fileName = "memo-\(newMemo.id.uuidString).caf"
        newMemo.audioFileName = fileName
        context.insert(newMemo)
        try? context.save()
        do {
            try recorder.start(fileName: fileName,
                               contextualStrings: MemoProcessor.shared.dictionaryTerms(context),
                               allowServerSpeech: settings.allowServerSpeechRecognition)
            memo = newMemo
            RecordingSession.activeMemoID = newMemo.id
            Haptics.tap()
        } catch {
            context.delete(newMemo)
            try? context.save()
            errorMessage = error.localizedDescription
        }
    }

    private func finish() {
        guard let memo else { return }
        let duration = recorder.stop()
        RecordingSession.activeMemoID = nil
        memo.audioDuration = duration
        memo.processingStatus = .pendingTranscription
        if !recorder.liveTranscript.isEmpty {
            // Brouillon de transcription en direct, remplacé par la transcription complète du fichier.
            memo.rawTranscript = ""
        }
        try? context.save()
        Haptics.success()
        finishedMemo = memo
        Task { await MemoProcessor.shared.process(memo, context: context) }
    }

    private func cancelRecording() {
        recorder.cancel()
        RecordingSession.activeMemoID = nil
        if let memo { context.delete(memo); try? context.save() }
        dismiss()
    }
}
