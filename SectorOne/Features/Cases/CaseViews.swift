import SwiftUI
import SwiftData
import SectorOneCore

struct CaseRow: View {
    let trainingCase: TrainingCase

    var body: some View {
        HStack(alignment: .top, spacing: DS.Spacing.m) {
            RoundedRectangle(cornerRadius: 2)
                .fill(trainingCase.category?.color ?? DS.Palette.archived)
                .frame(width: 4)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(trainingCase.title).font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary).lineLimit(2)
                    if trainingCase.isDemo { DemoBadge() }
                }
                HStack(spacing: DS.Spacing.s) {
                    StatusBadge(style: trainingCase.status.style)
                    if trainingCase.priority <= .high { StatusBadge(style: trainingCase.priority.style, compact: true) }
                    if trainingCase.isOverdue { OverdueBadge() }
                }
                HStack(spacing: DS.Spacing.m) {
                    if let date = trainingCase.eventDate {
                        Label(date.shortFrench, systemImage: "calendar")
                    }
                    if let due = trainingCase.dueDate {
                        Label("Éch. \(due.shortFrench)", systemImage: "flag")
                    }
                    if trainingCase.openTaskCount > 0 {
                        Label("\(trainingCase.openTaskCount)", systemImage: "checklist")
                    }
                    if !trainingCase.peopleNames.isEmpty {
                        Label(trainingCase.peopleNames.joined(separator: ", "), systemImage: "person").lineLimit(1)
                    }
                }
                .font(.caption)
                .foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
        .pointerHover()
        .accessibilityElement(children: .combine)
    }
}

enum CaseFilter: Hashable {
    case all, waiting, overdue, closed
    case category(String)
}

struct CasesListView: View {
    let filter: CaseFilter
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]
    @State private var statusScope: Scope = .open
    @State private var search = ""
    @State private var showNew = false

    enum Scope: String, CaseIterable { case open = "Actifs", waiting = "En attente", closed = "Clos", all = "Tous" }

    private var category: TrainingCategory? {
        if case .category(let code) = filter { return categories.first { $0.code == code } }
        return nil
    }

    private var filtered: [TrainingCase] {
        cases.filter { c in
            switch filter {
            case .category(let code): if c.category?.code != code { return false }
            case .waiting: if !c.status.isWaiting { return false }
            case .overdue: if !c.isOverdue { return false }
            case .closed: if c.status.isOpen { return false }
            case .all: break
            }
            switch statusScope {
            case .open: if !c.status.isOpen { return false }
            case .waiting: if !c.status.isWaiting { return false }
            case .closed: if c.status.isOpen { return false }
            case .all: break
            }
            if !search.isEmpty {
                let haystack = ([c.title, c.caseDescription, c.subcategoryName ?? ""] + c.peopleNames + c.tags).joined(separator: " ")
                return TextNormalizer.fuzzyContains(haystack, query: search)
            }
            return true
        }
        .sorted { a, b in
            if a.isOverdue != b.isOverdue { return a.isOverdue }
            if a.priority != b.priority { return a.priority < b.priority }
            return a.updatedAt > b.updatedAt
        }
    }

    var body: some View {
        List {
            if filter != .waiting {
                Picker("Affichage", selection: $statusScope) {
                    ForEach(Scope.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
            }
            if filtered.isEmpty {
                EmptyStateView(icon: "folder", title: "Aucun dossier",
                               message: "Les dossiers sont créés à partir de vos mémos validés, ou manuellement.",
                               actionTitle: "Nouveau dossier") { showNew = true }
                    .listRowBackground(Color.clear)
            }
            ForEach(filtered) { c in
                NavigationLink { CaseDetailView(trainingCase: c) } label: { CaseRow(trainingCase: c) }
            }
        }
        .searchable(text: $search, prompt: "Filtrer les dossiers")
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle(title)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNew = true } label: { Image(systemName: "plus") }.accessibilityLabel("Nouveau dossier")
            }
        }
        .sheet(isPresented: $showNew) {
            NavigationStack { CaseEditorView(trainingCase: nil, presetCategory: category) }
        }
        .onAppear { if filter == .waiting { statusScope = .all } }
    }

    private var title: String {
        switch filter {
        case .all: return "Dossiers"
        case .waiting: return "En attente de réponse"
        case .overdue: return "Dossiers en retard"
        case .closed: return "Archives"
        case .category: return category?.name ?? "Dossiers"
        }
    }
}

struct CaseDetailView: View {
    @Bindable var trainingCase: TrainingCase
    @Environment(\.modelContext) private var context
    @State private var showEdit = false
    @State private var showNewTask = false
    @State private var showNewNote = false
    @State private var confirmCancel = false
    @State private var showMove = false
    @State private var newEventDate = Date()
    @State private var history: [ActivityLogEntry] = []
    @State private var reminders: [ReminderItem] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                headerCard
                if !trainingCase.ambiguityNotes.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(trainingCase.ambiguityNotes, id: \.self) { InfoBanner(icon: "questionmark.circle", text: $0, color: DS.Palette.soon) }
                    }
                }
                if let done = trainingCase.progressCompleted, let total = trainingCase.progressTotal {
                    ProgressBarView(completed: done, total: total).card()
                }
                if trainingCase.followUpRecipient != nil || trainingCase.followUpNextDate != nil { followUpCard }
                tasksCard
                remindersCard
                if !trainingCase.caseDescription.isEmpty {
                    VStack(alignment: .leading, spacing: DS.Spacing.s) {
                        SectionHeader("Description et informations", icon: "text.alignleft")
                        Text(trainingCase.caseDescription).font(.body).foregroundStyle(DS.Palette.textPrimary).textSelection(.enabled)
                    }.card()
                }
                linkedCard
                historyCard
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 820)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle(trainingCase.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Modifier", systemImage: "pencil") { showEdit = true }
                    Menu("Changer le statut", systemImage: "flag") {
                        ForEach(CaseStatus.allCases, id: \.self) { status in
                            Button(status.label) { setStatus(status) }
                        }
                    }
                    if trainingCase.eventDate != nil {
                        Button("Déplacer l'événement", systemImage: "calendar.badge.clock") {
                            newEventDate = trainingCase.eventDate ?? Date(); showMove = true
                        }
                    }
                    if trainingCase.status.isOpen {
                        Button("Annuler le dossier", systemImage: "xmark.circle", role: .destructive) { confirmCancel = true }
                    }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .sheet(isPresented: $showEdit) { NavigationStack { CaseEditorView(trainingCase: trainingCase, presetCategory: nil) } }
        .sheet(isPresented: $showNewTask, onDismiss: reload) { NavigationStack { TaskEditorView(task: nil, presetCase: trainingCase) } }
        .sheet(isPresented: $showNewNote) { NavigationStack { NoteEditorView(note: nil, presetCase: trainingCase) } }
        .sheet(isPresented: $showMove) {
            NavigationStack {
                Form {
                    DatePicker("Nouvelle date", selection: $newEventDate)
                    Section {
                        Button("Déplacer et recalculer les rappels relatifs") { move(recompute: true) }
                        Button("Déplacer sans modifier les rappels") { move(recompute: false) }
                    } footer: {
                        Text("Les rappels relatifs (J-3, la veille…) peuvent être recalculés sur la nouvelle date. L'historique est conservé.")
                    }
                }
                .navigationTitle("Déplacer")
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Annuler") { showMove = false } } }
            }
            .presentationDetents([.medium])
        }
        .confirmationDialog("Annuler ce dossier ?", isPresented: $confirmCancel, titleVisibility: .visible) {
            Button("Annuler et désactiver les rappels", role: .destructive) { CaseFactory.cancel(trainingCase, disableReminders: true, context: context); reload() }
            Button("Annuler en conservant les rappels") { CaseFactory.cancel(trainingCase, disableReminders: false, context: context); reload() }
        } message: {
            Text("Le statut passe à « Annulé ». L'historique est conservé.")
        }
        .onAppear(perform: reload)
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.m) {
            HStack {
                CategoryChip(category: trainingCase.category)
                if let sub = trainingCase.subcategoryName { Text(sub).font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                Spacer()
                if trainingCase.isDemo { DemoBadge() }
            }
            Text(trainingCase.title).font(DS.Typography.title).foregroundStyle(DS.Palette.textPrimary)
            HStack {
                StatusBadge(style: trainingCase.status.style)
                StatusBadge(style: trainingCase.priority.style)
                if trainingCase.isOverdue { OverdueBadge() }
                if trainingCase.isInformation { Label("Information", systemImage: "info.circle").font(.caption).foregroundStyle(DS.Palette.textSecondary) }
            }
            Grid(alignment: .leading, horizontalSpacing: DS.Spacing.l, verticalSpacing: 6) {
                if let d = trainingCase.eventDate {
                    GridRow { Text("Événement").foregroundStyle(DS.Palette.textSecondary); Text(trainingCase.hasEventTime ? d.dayTimeFrench : d.longFrench) }
                }
                if let d2 = trainingCase.secondaryEventDate {
                    GridRow { Text("2e date").foregroundStyle(DS.Palette.textSecondary); Text(d2.longFrench) }
                }
                if let due = trainingCase.dueDate {
                    GridRow { Text("Échéance").foregroundStyle(DS.Palette.textSecondary); Text(due.longFrench) }
                }
                if !trainingCase.peopleNames.isEmpty {
                    GridRow { Text("Personnes").foregroundStyle(DS.Palette.textSecondary); Text(trainingCase.peopleNames.joined(separator: ", ")) }
                }
                GridRow { Text("Créé le").foregroundStyle(DS.Palette.textSecondary); Text(trainingCase.createdAt.dayTimeFrench) }
                if let closed = trainingCase.closedAt {
                    GridRow { Text("Clos le").foregroundStyle(DS.Palette.textSecondary); Text(closed.dayTimeFrench) }
                }
            }
            .font(.subheadline)
        }
        .card()
    }

    private var followUpCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Relance", icon: "arrowshape.turn.up.right")
            if let r = trainingCase.followUpRecipient { LabeledContent("Destinataire", value: r) }
            if let d = trainingCase.followUpRequestDate { LabeledContent("Demande du", value: d.shortFrench) }
            if let n = trainingCase.followUpNextDate { LabeledContent("Prochaine relance", value: n.shortFrench) }
            HStack {
                Button("Réponse reçue") {
                    ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: "réponse reçue")
                    setStatus(.inProgress)
                }.buttonStyle(.borderedProminent)
                Button("Relance effectuée") {
                    ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: "relance effectuée")
                    trainingCase.followUpNextDate = Calendar.current.date(byAdding: .day, value: 2, to: Date())
                    try? context.save()
                }.buttonStyle(.bordered)
            }
            .font(.subheadline)
            Text("Sans intégration de messagerie, l'application ne suppose jamais qu'une réponse a été reçue.")
                .font(.caption).foregroundStyle(DS.Palette.textSecondary)
        }
        .card()
    }

    private var tasksCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Actions", icon: "checklist", trailing: AnyView(
                Button { showNewTask = true } label: { Image(systemName: "plus.circle") }.accessibilityLabel("Ajouter une tâche")))
            if trainingCase.taskList.isEmpty {
                Text("Aucune action.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            }
            ForEach(trainingCase.taskList) { task in
                TaskRow(task: task, showCase: false)
                Divider()
            }
        }
        .card()
    }

    private var remindersCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Rappels", icon: "bell")
            if reminders.isEmpty {
                Text("Aucun rappel.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            }
            ForEach(reminders) { r in
                ReminderRow(reminder: r)
            }
        }
        .card()
    }

    private var linkedCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Mémos et notes", icon: "link", trailing: AnyView(
                Button { showNewNote = true } label: { Image(systemName: "square.and.pencil") }.accessibilityLabel("Ajouter une note")))
            ForEach(trainingCase.memos ?? []) { memo in
                NavigationLink { MemoDetailView(memo: memo) } label: { MemoRow(memo: memo) }.buttonStyle(.plain)
            }
            ForEach(trainingCase.notes ?? []) { note in
                NavigationLink { NoteEditorView(note: note) } label: {
                    Label(note.displayTitle, systemImage: "note.text").font(.subheadline)
                }.buttonStyle(.plain)
            }
            if (trainingCase.memos ?? []).isEmpty && (trainingCase.notes ?? []).isEmpty {
                Text("Aucun mémo ni note liés.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            }
        }
        .card()
    }

    private var historyCard: some View {
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Historique", icon: "clock.arrow.circlepath")
            ForEach(history) { entry in
                VStack(alignment: .leading, spacing: 2) {
                    Text(entry.actionType.capitalized).font(.subheadline.weight(.medium))
                    if let old = entry.previousValue, let new = entry.newValue {
                        Text("\(old) → \(new)").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                    } else if let new = entry.newValue {
                        Text(new).font(.caption).foregroundStyle(DS.Palette.textSecondary)
                    }
                    Text(entry.timestamp.dayTimeFrench).font(.caption2).foregroundStyle(DS.Palette.textSecondary)
                }
            }
        }
        .card()
    }

    private func setStatus(_ status: CaseStatus) {
        guard status != trainingCase.status else { return }
        ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: "statut", from: trainingCase.status.label, to: status.label)
        trainingCase.status = status
        try? context.save()
        reload()
    }

    private func move(recompute: Bool) {
        CaseFactory.moveEvent(of: trainingCase, to: newEventDate, recomputeReminders: recompute, context: context)
        showMove = false
        reload()
    }

    private func reload() {
        let id = trainingCase.id
        history = (try? context.fetch(FetchDescriptor<ActivityLogEntry>(predicate: #Predicate { $0.entityID == id },
                                                                       sortBy: [SortDescriptor(\.timestamp, order: .reverse)]))) ?? []
        reminders = CaseFactory.reminders(for: trainingCase, context: context)
    }
}

struct ReminderRow: View {
    @Bindable var reminder: ReminderItem
    @Environment(\.modelContext) private var context

    var body: some View {
        HStack {
            Image(systemName: reminder.kind == .followUp ? "arrowshape.turn.up.right" : "bell")
                .foregroundStyle(reminder.status == .scheduled ? DS.Palette.accent : DS.Palette.archived)
            VStack(alignment: .leading) {
                Text(reminder.triggerDate.dayTimeFrench).font(.subheadline)
                Text(reminder.status.label + (reminder.isRelative ? " · relatif" : "")).font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer()
            if reminder.status == .scheduled || reminder.status == .pendingSlot {
                Button("Désactiver") {
                    reminder.status = .disabled
                    NotificationService.shared.cancel(reminder)
                    try? context.save()
                }
                .font(.caption)
                .buttonStyle(.bordered)
            } else if reminder.status == .disabled, reminder.triggerDate > Date() {
                Button("Réactiver") {
                    reminder.status = .scheduled
                    try? context.save()
                    Task { await NotificationService.shared.resync() }
                }
                .font(.caption)
                .buttonStyle(.bordered)
            }
        }
    }
}

struct CaseEditorView: View {
    let trainingCase: TrainingCase?
    let presetCategory: TrainingCategory?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]

    @State private var title = ""
    @State private var details = ""
    @State private var categoryCode = CategoryCode.general
    @State private var subcategory = ""
    @State private var status: CaseStatus = .todo
    @State private var priority: Priority = .normal
    @State private var hasEventDate = false
    @State private var eventDate = Date()
    @State private var hasDueDate = false
    @State private var dueDate = Date()
    @State private var people = ""
    @State private var tags = ""

    private var selectedCategory: TrainingCategory? { categories.first { $0.code == categoryCode } }

    var body: some View {
        Form {
            Section {
                TextField("Titre", text: $title, axis: .vertical)
                TextField("Description", text: $details, axis: .vertical).lineLimit(3...8)
            }
            Section {
                Picker("Catégorie", selection: $categoryCode) {
                    ForEach(categories) { Label($0.name, systemImage: $0.icon).tag($0.code) }
                }
                if let subs = selectedCategory?.subcategoryList, !subs.isEmpty {
                    Picker("Sous-catégorie", selection: $subcategory) {
                        Text("Aucune").tag("")
                        ForEach(subs) { Text($0.name).tag($0.name) }
                    }
                }
                Picker("Statut", selection: $status) { ForEach(CaseStatus.allCases, id: \.self) { Text($0.label).tag($0) } }
                Picker("Priorité", selection: $priority) { ForEach(Priority.allCases, id: \.self) { Text($0.label).tag($0) } }
            }
            Section {
                Toggle("Date d'événement", isOn: $hasEventDate)
                if hasEventDate { DatePicker("Événement", selection: $eventDate) }
                Toggle("Échéance", isOn: $hasDueDate)
                if hasDueDate { DatePicker("Échéance", selection: $dueDate) }
            }
            Section {
                TextField("Personnes (ex. Cdt Benali, OPL Haddad)", text: $people)
                TextField("Étiquettes (séparées par des virgules)", text: $tags)
            } footer: {
                Text("Les personnes sont rattachées par nom exact ; aucune fusion automatique.")
            }
        }
        .navigationTitle(trainingCase == nil ? "Nouveau dossier" : "Modifier")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer") { save() }.disabled(title.trimmingCharacters(in: .whitespaces).isEmpty) }
        }
        .onAppear(perform: load)
    }

    private func load() {
        if let c = trainingCase {
            title = c.title; details = c.caseDescription; categoryCode = c.category?.code ?? CategoryCode.general
            subcategory = c.subcategoryName ?? ""; status = c.status; priority = c.priority
            hasEventDate = c.eventDate != nil; eventDate = c.eventDate ?? Date()
            hasDueDate = c.dueDate != nil; dueDate = c.dueDate ?? Date()
            people = c.peopleNames.joined(separator: ", "); tags = c.tags.joined(separator: ", ")
        } else if let presetCategory {
            categoryCode = presetCategory.code
        }
    }

    private func save() {
        let c = trainingCase ?? TrainingCase(title: title, category: nil)
        if trainingCase == nil { context.insert(c) }
        if trainingCase != nil && c.status != status {
            ActivityLogger.log(context, entityID: c.id, type: "case", action: "statut", from: c.status.label, to: status.label)
        }
        c.title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        c.caseDescription = details
        c.category = selectedCategory
        c.subcategoryName = subcategory.isEmpty ? nil : subcategory
        c.status = status
        c.priority = priority
        c.eventDate = hasEventDate ? eventDate : nil
        c.hasEventTime = hasEventDate
        c.dueDate = hasDueDate ? dueDate : nil
        c.tags = tags.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let names = people.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        c.people = names.map { CaseFactory.findOrCreatePerson($0, context: context) }
        c.updatedAt = Date()
        ActivityLogger.log(context, entityID: c.id, type: "case", action: trainingCase == nil ? "création manuelle" : "modification")
        try? context.save()
        dismiss()
    }
}
