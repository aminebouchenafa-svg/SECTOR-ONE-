import SwiftUI
import SwiftData
import PhotosUI
import UniformTypeIdentifiers
import SectorOneCore

struct NotesListView: View {
    @Query(sort: \NoteItem.updatedAt, order: .reverse) private var notes: [NoteItem]
    @Environment(\.modelContext) private var context
    @State private var search = ""
    @State private var showNew = false

    private var filtered: [NoteItem] {
        notes.filter { search.isEmpty || TextNormalizer.fuzzyContains($0.title + " " + $0.content, query: search) }
    }

    var body: some View {
        List {
            if filtered.isEmpty {
                EmptyStateView(icon: "note.text", title: "Aucune note", message: "Notes, comptes rendus, checklists : tout se retrouve ici.",
                               actionTitle: "Nouvelle note") { showNew = true }
                    .listRowBackground(Color.clear)
            }
            let pinned = filtered.filter(\.isPinned)
            if !pinned.isEmpty {
                Section("Épinglées") { ForEach(pinned) { row($0) } }
            }
            Section(pinned.isEmpty ? "" : "Notes") { ForEach(filtered.filter { !$0.isPinned }) { row($0) } }
        }
        .searchable(text: $search, prompt: "Rechercher dans les notes")
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Notes")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNew = true } label: { Image(systemName: "square.and.pencil") }.accessibilityLabel("Nouvelle note")
            }
        }
        .sheet(isPresented: $showNew) { NavigationStack { NoteEditorView(note: nil) } }
    }

    private func row(_ note: NoteItem) -> some View {
        NavigationLink { NoteEditorView(note: note) } label: {
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    if note.isPinned { Image(systemName: "pin.fill").font(.caption).foregroundStyle(DS.Palette.soon) }
                    Text(note.displayTitle).font(.subheadline.weight(.semibold)).lineLimit(1)
                    if note.isDemo { DemoBadge() }
                }
                Text(note.content.replacingOccurrences(of: "\n", with: " ")).font(.caption).foregroundStyle(DS.Palette.textSecondary).lineLimit(2)
                HStack {
                    Text(note.updatedAt.dayTimeFrench)
                    if let c = note.category { Text("· \(c.name)") }
                    if note.analyzedAt != nil { Label("analysée", systemImage: "sparkles") }
                }
                .font(.caption2).foregroundStyle(DS.Palette.textSecondary)
            }
        }
        .swipeActions {
            Button(note.isPinned ? "Désépingler" : "Épingler") { note.isPinned.toggle(); try? context.save() }.tint(DS.Palette.soon)
            Button("Supprimer", role: .destructive) { context.delete(note); try? context.save() }
        }
    }
}

/// Éditeur de notes : Markdown léger, sauvegarde automatique, pièces jointes,
/// et bouton « Analyser avec l'assistant » (validation obligatoire avant création).
struct NoteEditorView: View {
    let note: NoteItem?
    var presetCase: TrainingCase? = nil
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]

    @State private var working: NoteItem?
    @State private var title = ""
    @State private var content = ""
    @State private var noteType = "simple"
    @State private var categoryCode = ""
    @State private var preview = false
    @State private var analysisMemo: Memo?
    @State private var analyzing = false
    @State private var photoItem: PhotosPickerItem?
    @State private var showFileImporter = false
    @State private var attachments: [AttachmentItem] = []

    static let types: [(String, String)] = [("simple", "Note simple"), ("rich", "Note enrichie"), ("checklist", "Checklist"),
                                             ("report", "Compte rendu"), ("meeting", "Note de réunion"), ("ideas", "Liste d'idées"),
                                             ("pilot", "Note pilote"), ("case", "Note de dossier")]

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                TextField("Titre", text: $title).font(.title2.weight(.semibold))
                Picker("Type", selection: $noteType) { ForEach(Self.types, id: \.0) { Text($0.1).tag($0.0) } }
                    .labelsHidden()
            }
            .padding(.horizontal, DS.Spacing.l)
            .padding(.top, DS.Spacing.m)

            if preview {
                ScrollView { MarkdownBlockView(content: $content).padding(DS.Spacing.l) }
            } else {
                TextEditor(text: $content)
                    .font(.body)
                    .scrollContentBackground(.hidden)
                    .padding(.horizontal, DS.Spacing.m)
            }
            if !attachments.isEmpty {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(attachments) { a in
                            Label(a.filename, systemImage: a.fileType.hasPrefix("image") ? "photo" : "doc")
                                .font(.caption).padding(6).background(DS.Palette.card, in: Capsule())
                        }
                    }.padding(.horizontal)
                }
            }
            formattingBar
        }
        .screenBackground()
        .navigationTitle(note == nil && working == nil ? "Nouvelle note" : "Note")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Fermer") { save(); dismiss() } }
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Toggle(isOn: $preview) { Label("Aperçu", systemImage: "eye") }
                    Button { analyze() } label: { Label("Analyser avec l'assistant", systemImage: "sparkles") }
                        .disabled(content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    Picker("Catégorie", selection: $categoryCode) {
                        Text("Aucune").tag("")
                        ForEach(categories) { Text($0.name).tag($0.code) }
                    }
                    Button { working?.isPinned.toggle(); save() } label: {
                        Label(working?.isPinned == true ? "Désépingler" : "Épingler", systemImage: "pin")
                    }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .overlay { if analyzing { ProgressView("Analyse…").padding().background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)) } }
        .sheet(item: $analysisMemo) { memo in
            NavigationStack {
                if let result = memo.pendingAnalysis {
                    AnalysisReviewView(memo: memo, draft: ReviewDraft(result: result))
                } else {
                    EmptyStateView(icon: "sparkles", title: "Aucun élément détecté", message: memo.processingError ?? "La note a été conservée telle quelle.")
                }
            }
        }
        .onChange(of: photoItem) { _, item in Task { await importPhoto(item) } }
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.pdf, .image, .plainText, .data]) { result in
            if case .success(let url) = result { importFile(url) }
        }
        .onAppear(perform: load)
        .onChange(of: content) { _, _ in scheduleAutosave() }
        .onChange(of: title) { _, _ in scheduleAutosave() }
        .onDisappear { save() }
    }

    @State private var autosaveTask: Task<Void, Never>?

    private var formattingBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: DS.Spacing.l) {
                fmt("textformat.size.larger", "Titre") { insertLinePrefix("# ") }
                fmt("textformat.size", "Sous-titre") { insertLinePrefix("## ") }
                fmt("bold", "Gras") { content += "**texte**" }
                fmt("italic", "Italique") { content += "*texte*" }
                fmt("list.bullet", "Liste") { insertLinePrefix("- ") }
                fmt("checklist", "Case à cocher") { insertLinePrefix("- [ ] ") }
                fmt("minus", "Séparateur") { content += (content.hasSuffix("\n") || content.isEmpty ? "" : "\n") + "---\n" }
                fmt("link", "Lien") { content += "[titre](https://)" }
                PhotosPicker(selection: $photoItem, matching: .images) { Image(systemName: "photo") }.accessibilityLabel("Ajouter une image")
                fmt("paperclip", "Joindre un document") { showFileImporter = true }
            }
            .padding(.horizontal, DS.Spacing.l)
            .padding(.vertical, DS.Spacing.m)
        }
        .background(DS.Palette.card)
        .overlay(alignment: .top) { Divider() }
    }

    private func fmt(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: icon) }.accessibilityLabel(label)
    }

    private func insertLinePrefix(_ prefix: String) {
        if !content.isEmpty && !content.hasSuffix("\n") { content += "\n" }
        content += prefix
    }

    private func load() {
        guard working == nil else { return }
        if let note {
            working = note
            title = note.title; content = note.content; noteType = note.noteTypeRaw
            categoryCode = note.category?.code ?? ""
            let id = note.id
            attachments = (try? context.fetch(FetchDescriptor<AttachmentItem>(predicate: #Predicate { $0.linkedEntityID == id }))) ?? []
        } else if let presetCase {
            categoryCode = presetCase.category?.code ?? ""
            noteType = "case"
        }
    }

    private func scheduleAutosave() {
        autosaveTask?.cancel()
        autosaveTask = Task {
            try? await Task.sleep(for: .seconds(1.5))
            guard !Task.isCancelled else { return }
            save()
        }
    }

    private func save() {
        let hasText = !(title + content).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        guard hasText || working != nil else { return }
        let n = working ?? {
            let created = NoteItem()
            context.insert(created)
            created.trainingCase = presetCase
            working = created
            return created
        }()
        guard n.title != title || n.content != content || n.noteTypeRaw != noteType || n.category?.code != (categoryCode.isEmpty ? nil : categoryCode) else { return }
        n.title = title
        n.content = content
        n.noteTypeRaw = noteType
        n.category = categories.first { $0.code == categoryCode }
        n.updatedAt = Date()
        try? context.save()
    }

    private func analyze() {
        save()
        guard let n = working else { return }
        let memo = Memo(sourceType: .note)
        memo.title = n.displayTitle
        memo.rawTranscript = n.content
        memo.correctedTranscript = n.content
        memo.processingStatus = .transcribed
        context.insert(memo)
        n.analyzedAt = Date()
        try? context.save()
        analyzing = true
        Task {
            await MemoProcessor.shared.runAnalysis(memo, context: context)
            analyzing = false
            analysisMemo = memo
        }
    }

    private func importPhoto(_ item: PhotosPickerItem?) async {
        guard let item, let data = try? await item.loadTransferable(type: Data.self) else { return }
        storeAttachment(data: data, filename: "Image \(Date().shortFrench).jpg", type: "image/jpeg")
        content += (content.hasSuffix("\n") || content.isEmpty ? "" : "\n") + "📎 Image jointe\n"
    }

    private func importFile(_ url: URL) {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        guard let data = try? Data(contentsOf: url) else { return }
        storeAttachment(data: data, filename: url.lastPathComponent, type: UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream")
        content += (content.hasSuffix("\n") || content.isEmpty ? "" : "\n") + "📎 \(url.lastPathComponent)\n"
    }

    private func storeAttachment(data: Data, filename: String, type: String) {
        save()
        if working == nil {
            let created = NoteItem(title: title, content: content)
            context.insert(created)
            working = created
        }
        let stored = UUID().uuidString + "-" + filename.replacingOccurrences(of: "/", with: "_")
        let url = AppPaths.attachments.appendingPathComponent(stored)
        #if os(iOS)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try? data.write(to: url, options: [.atomic])
        #endif
        let attachment = AttachmentItem(filename: filename, fileType: type, storedFileName: stored, linkedEntityID: working?.id)
        context.insert(attachment)
        attachments.append(attachment)
        try? context.save()
    }
}

/// Rendu Markdown léger avec cases à cocher interactives.
struct MarkdownBlockView: View {
    @Binding var content: String

    var body: some View {
        let lines = content.components(separatedBy: "\n")
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(lines.enumerated()), id: \.offset) { index, line in
                lineView(line, index: index)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func lineView(_ line: String, index: Int) -> some View {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("## ") {
            Text(inline(String(trimmed.dropFirst(3)))).font(.title3.weight(.semibold))
        } else if trimmed.hasPrefix("# ") {
            Text(inline(String(trimmed.dropFirst(2)))).font(.title2.weight(.bold))
        } else if trimmed == "---" {
            Divider()
        } else if trimmed.hasPrefix("- [ ] ") || trimmed.hasPrefix("- [x] ") || trimmed.hasPrefix("- [X] ") {
            let checked = !trimmed.hasPrefix("- [ ] ")
            Button { toggle(index: index, checked: checked) } label: {
                HStack(alignment: .top) {
                    Image(systemName: checked ? "checkmark.square.fill" : "square").foregroundStyle(checked ? DS.Palette.done : DS.Palette.textSecondary)
                    Text(inline(String(trimmed.dropFirst(6)))).strikethrough(checked).foregroundStyle(DS.Palette.textPrimary)
                }
            }
            .buttonStyle(.plain)
        } else if trimmed.hasPrefix("- ") {
            HStack(alignment: .top) { Text("•"); Text(inline(String(trimmed.dropFirst(2)))) }
        } else if trimmed.isEmpty {
            Spacer().frame(height: 4)
        } else {
            Text(inline(line))
        }
    }

    private func inline(_ s: String) -> AttributedString {
        (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
    }

    private func toggle(index: Int, checked: Bool) {
        var lines = content.components(separatedBy: "\n")
        guard lines.indices.contains(index) else { return }
        lines[index] = checked
            ? lines[index].replacingOccurrences(of: "- [x] ", with: "- [ ] ").replacingOccurrences(of: "- [X] ", with: "- [ ] ")
            : lines[index].replacingOccurrences(of: "- [ ] ", with: "- [x] ")
        content = lines.joined(separator: "\n")
    }
}
