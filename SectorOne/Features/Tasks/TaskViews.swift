import SwiftUI
import SwiftData
import SectorOneCore

struct TaskRow: View {
    @Bindable var task: TaskItem
    var showCase = true
    @Environment(\.modelContext) private var context

    var body: some View {
        HStack(alignment: .top, spacing: DS.Spacing.m) {
            Button {
                toggleDone()
            } label: {
                Image(systemName: task.status == .done ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(task.status == .done ? DS.Palette.done : (task.effectiveCategory?.color ?? DS.Palette.accent))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(task.status == .done ? "Rouvrir la tâche" : "Marquer comme terminée")

            NavigationLink { TaskEditorView(task: task, presetCase: nil) } label: {
                VStack(alignment: .leading, spacing: 3) {
                    HStack {
                        Text(task.title)
                            .font(.subheadline)
                            .strikethrough(task.status == .done)
                            .foregroundStyle(task.status == .done ? DS.Palette.textSecondary : DS.Palette.textPrimary)
                            .lineLimit(2)
                        if task.origin == .suggested { OriginBadge(origin: .suggested) }
                        if task.isDemo { DemoBadge() }
                    }
                    HStack(spacing: DS.Spacing.s) {
                        if task.isOverdue { OverdueBadge() }
                        if let due = task.dueDate {
                            Label(task.hasDueTime ? due.dayTimeFrench : due.shortFrench, systemImage: "calendar")
                        }
                        if task.priority <= .high { Image(systemName: task.priority.style.icon).foregroundStyle(task.priority.style.color).accessibilityLabel(task.priority.label) }
                        if task.status == .waiting || task.status == .inProgress { Text(task.status.label) }
                        if showCase, let c = task.trainingCase { Label(c.title, systemImage: "folder").lineLimit(1) }
                        if !task.subtaskList.isEmpty {
                            Label("\(task.subtaskList.filter(\.isDone).count)/\(task.subtaskList.count)", systemImage: "list.bullet")
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(DS.Palette.textSecondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(.plain)
        }
        .pointerHover()
    }

    private func toggleDone() {
        Haptics.tap()
        if task.status == .done {
            task.status = .todo
            ActivityLogger.log(context, entityID: task.id, type: "task", action: "réouverture")
        } else {
            task.status = .done
            ActivityLogger.log(context, entityID: task.id, type: "task", action: "terminée")
            TaskActions.spawnNextOccurrenceIfRecurring(task, context: context)
            TaskActions.closeReminders(of: task, context: context)
        }
        try? context.save()
    }
}

enum TaskActions {
    /// Tâche récurrente : à l'achèvement, l'occurrence suivante est créée.
    static func spawnNextOccurrenceIfRecurring(_ task: TaskItem, context: ModelContext) {
        guard let rule = task.recurrenceRule, let due = task.dueDate else { return }
        let component: Calendar.Component
        switch rule {
        case "daily": component = .day
        case "weekly": component = .weekOfYear
        case "monthly": component = .month
        default: return
        }
        guard let next = Calendar.current.date(byAdding: component, value: 1, to: due) else { return }
        let copy = duplicate(task, context: context)
        copy.dueDate = next
        copy.recurrenceRule = rule
    }

    @discardableResult
    static func duplicate(_ task: TaskItem, context: ModelContext) -> TaskItem {
        let copy = TaskItem(title: task.title)
        copy.taskDescription = task.taskDescription
        copy.priorityRaw = task.priorityRaw
        copy.dueDate = task.dueDate
        copy.hasDueTime = task.hasDueTime
        copy.category = task.category
        copy.trainingCase = task.trainingCase
        copy.personName = task.personName
        copy.listName = task.listName
        copy.sortOrder = task.sortOrder + 1
        context.insert(copy)
        for sub in task.subtaskList {
            let s = SubtaskItem(title: sub.title, sortOrder: sub.sortOrder)
            s.task = copy
            context.insert(s)
        }
        return copy
    }

    static func postpone(_ task: TaskItem, days: Int, context: ModelContext) {
        let base = max(task.dueDate ?? Date(), Calendar.current.startOfDay(for: Date()))
        let old = task.dueDate?.shortFrench
        task.dueDate = Calendar.current.date(byAdding: .day, value: days, to: base)
        ActivityLogger.log(context, entityID: task.id, type: "task", action: "report", from: old, to: task.dueDate?.shortFrench)
    }

    static func closeReminders(of task: TaskItem, context: ModelContext) {
        let id = task.id
        let reminders = (try? context.fetch(FetchDescriptor<ReminderItem>(predicate: #Predicate { $0.linkedEntityID == id }))) ?? []
        for r in reminders where r.status == .scheduled || r.status == .pendingSlot {
            r.status = .done
            NotificationService.shared.cancel(r)
        }
    }
}

enum TaskSmartFilter: String, CaseIterable, Identifiable {
    case today = "Aujourd'hui", tomorrow = "Demain", week = "Cette semaine", month = "Ce mois-ci", overdue = "En retard",
         noDate = "Sans échéance", waiting = "En attente", done = "Terminées", all = "Toutes", archived = "Archivées"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .today: return "sun.max"
        case .tomorrow: return "sunrise"
        case .week: return "calendar.badge.clock"
        case .month: return "calendar"
        case .overdue: return "clock.badge.exclamationmark"
        case .noDate: return "tray"
        case .waiting: return "hourglass"
        case .done: return "checkmark.circle"
        case .all: return "list.bullet"
        case .archived: return "archivebox"
        }
    }

    func matches(_ t: TaskItem, now: Date = Date()) -> Bool {
        let cal = Calendar.current
        if self == .archived { return t.isArchived }
        if t.isArchived { return false }
        switch self {
        case .today: return t.status.isOpen && (t.dueDate.map { cal.isDateInToday($0) || $0 < now } ?? false)
        case .tomorrow: return t.status.isOpen && (t.dueDate.map { cal.isDateInTomorrow($0) } ?? false)
        case .week: return t.status.isOpen && (t.dueDate.map { cal.isDate($0, equalTo: now, toGranularity: .weekOfYear) } ?? false)
        case .month: return t.status.isOpen && (t.dueDate.map { cal.isDate($0, equalTo: now, toGranularity: .month) } ?? false)
        case .overdue: return t.isOverdue
        case .noDate: return t.status.isOpen && t.dueDate == nil
        case .waiting: return t.status == .waiting
        case .done: return t.status == .done
        case .all: return t.status != .cancelled
        case .archived: return t.isArchived
        }
    }
}

struct TasksView: View {
    var initialFilter: TaskSmartFilter = .today
    @Query(sort: [SortDescriptor(\TaskItem.sortOrder), SortDescriptor(\TaskItem.createdAt)]) private var tasks: [TaskItem]
    @Environment(\.modelContext) private var context
    @State private var filter: TaskSmartFilter = .today
    @State private var kanban = false
    @State private var showNew = false
    @State private var selection = Set<UUID>()
    @State private var search = ""
    @State private var listFilter: String?
    @State private var didInit = false

    private var lists: [String] { Array(Set(tasks.compactMap(\.listName))).sorted() }

    private var filtered: [TaskItem] {
        tasks.filter { filter.matches($0) }
            .filter { listFilter == nil || $0.listName == listFilter }
            .filter { search.isEmpty || TextNormalizer.fuzzyContains($0.title + " " + $0.taskDescription + " " + ($0.trainingCase?.title ?? ""), query: search) }
            .sorted { a, b in
                if filter == .all { return a.sortOrder < b.sortOrder }
                if a.isOverdue != b.isOverdue { return a.isOverdue }
                return (a.dueDate ?? .distantFuture) < (b.dueDate ?? .distantFuture)
            }
    }

    var body: some View {
        Group {
            if kanban { KanbanBoard(tasks: tasks.filter { !$0.isArchived && $0.status != .cancelled }) } else { list }
        }
        .screenBackground()
        .navigationTitle("Tâches")
        .searchable(text: $search, prompt: "Rechercher une tâche")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNew = true } label: { Image(systemName: "plus") }.accessibilityLabel("Nouvelle tâche")
            }
            ToolbarItem(placement: .secondaryAction) {
                Toggle(isOn: $kanban) { Label("Vue Kanban", systemImage: "rectangle.split.3x1") }
            }
            if !kanban {
                ToolbarItem(placement: .topBarLeading) { EditButton() }
            }
        }
        .sheet(isPresented: $showNew) { NavigationStack { TaskEditorView(task: nil, presetCase: nil) } }
        .onAppear { if !didInit { filter = initialFilter; didInit = true } }
    }

    private var list: some View {
        List(selection: $selection) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: DS.Spacing.s) {
                    ForEach(TaskSmartFilter.allCases) { f in
                        let count = tasks.filter { f.matches($0) }.count
                        Button { filter = f } label: {
                            Label("\(f.rawValue) \(count > 0 ? "(\(count))" : "")", systemImage: f.icon)
                                .font(.caption.weight(.medium))
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(filter == f ? DS.Palette.accent.opacity(0.18) : DS.Palette.card, in: Capsule())
                                .overlay(Capsule().strokeBorder(filter == f ? DS.Palette.accent : DS.Palette.border))
                        }
                        .buttonStyle(.plain)
                    }
                    if !lists.isEmpty {
                        Menu {
                            Button("Toutes les listes") { listFilter = nil }
                            ForEach(lists, id: \.self) { l in Button(l) { listFilter = l } }
                        } label: {
                            Label(listFilter ?? "Listes", systemImage: "list.bullet.rectangle").font(.caption.weight(.medium))
                        }
                    }
                }
                .padding(.vertical, 4)
            }
            .listRowBackground(Color.clear)

            if filtered.isEmpty {
                EmptyStateView(icon: "checkmark.circle", title: "Rien ici", message: "Aucune tâche dans « \(filter.rawValue) ».",
                               actionTitle: "Nouvelle tâche") { showNew = true }
                    .listRowBackground(Color.clear)
            }
            ForEach(filtered) { task in
                TaskRow(task: task)
                    .tag(task.id)
                    .swipeActions(edge: .trailing) {
                        Button("Demain") { TaskActions.postpone(task, days: 1, context: context); try? context.save() }.tint(DS.Palette.soon)
                        Button(task.isArchived ? "Désarchiver" : "Archiver") { task.isArchived.toggle(); try? context.save() }.tint(DS.Palette.archived)
                    }
                    .swipeActions(edge: .leading) {
                        Button("Dupliquer") { TaskActions.duplicate(task, context: context); try? context.save() }.tint(DS.Palette.accent)
                    }
            }
            .onMove { from, to in
                guard filter == .all else { return }
                var ordered = filtered
                ordered.move(fromOffsets: from, toOffset: to)
                for (i, t) in ordered.enumerated() { t.sortOrder = i }
                try? context.save()
            }
        }
        .scrollContentBackground(.hidden)
        // Clavier : Suppr archive la sélection ; ⌘↩ termine la sélection.
        .onDeleteCommand { bulk { $0.isArchived = true } }
        .safeAreaInset(edge: .bottom) {
            if !selection.isEmpty {
                HStack {
                    Button("Terminer (\(selection.count))") { bulk { $0.status = .done } }
                        .keyboardShortcut(.return, modifiers: .command)
                    Spacer()
                    Button("Reporter à demain") { bulk { TaskActions.postpone($0, days: 1, context: context) } }
                    Spacer()
                    Button("Archiver") { bulk { $0.isArchived = true } }
                }
                .padding()
                .background(.regularMaterial)
            }
        }
    }

    private func bulk(_ action: (TaskItem) -> Void) {
        for t in tasks where selection.contains(t.id) { action(t) }
        try? context.save()
        selection.removeAll()
    }
}

/// Vue Kanban avec glisser-déposer entre colonnes.
struct KanbanBoard: View {
    let tasks: [TaskItem]
    @Environment(\.modelContext) private var context
    private let columns: [TaskStatus] = [.todo, .inProgress, .waiting, .done]

    var body: some View {
        ScrollView(.horizontal) {
            HStack(alignment: .top, spacing: DS.Spacing.m) {
                ForEach(columns, id: \.self) { status in
                    let items = tasks.filter { $0.status == status }
                    VStack(alignment: .leading, spacing: DS.Spacing.s) {
                        HStack {
                            Label(status.label, systemImage: status.style.icon).font(.headline).foregroundStyle(status.style.color)
                            Spacer()
                            Text("\(items.count)").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                        }
                        ScrollView {
                            VStack(spacing: DS.Spacing.s) {
                                ForEach(items) { task in
                                    NavigationLink { TaskEditorView(task: task, presetCase: nil) } label: {
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(task.title).font(.subheadline).foregroundStyle(DS.Palette.textPrimary).multilineTextAlignment(.leading)
                                            if let due = task.dueDate {
                                                Text(due.shortFrench).font(.caption).foregroundStyle(task.isOverdue ? DS.Palette.urgent : DS.Palette.textSecondary)
                                            }
                                            if let c = task.effectiveCategory { CategoryChip(category: c) }
                                        }
                                        .card(padding: DS.Spacing.m)
                                    }
                                    .buttonStyle(.plain)
                                    .draggable(task.id.uuidString)
                                }
                            }
                        }
                    }
                    .padding(DS.Spacing.m)
                    .frame(width: 280)
                    .frame(maxHeight: .infinity, alignment: .top)
                    .background(DS.Palette.backgroundSecondary, in: RoundedRectangle(cornerRadius: DS.Radius.l))
                    .dropDestination(for: String.self) { ids, _ in
                        for id in ids {
                            if let t = tasks.first(where: { $0.id.uuidString == id }) {
                                ActivityLogger.log(context, entityID: t.id, type: "task", action: "statut", from: t.status.label, to: status.label)
                                t.status = status
                            }
                        }
                        try? context.save()
                        return true
                    }
                }
            }
            .padding(DS.Spacing.l)
        }
    }
}

struct TaskEditorView: View {
    let task: TaskItem?
    let presetCase: TrainingCase?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query private var profiles: [UserProfile]

    @State private var title = ""
    @State private var details = ""
    @State private var categoryCode = ""
    @State private var caseID: UUID?
    @State private var priority: Priority = .normal
    @State private var status: TaskStatus = .todo
    @State private var hasStart = false
    @State private var startDate = Date()
    @State private var hasDue = false
    @State private var dueDate = Date()
    @State private var hasTime = false
    @State private var person = ""
    @State private var listName = ""
    @State private var recurrence = "none"
    @State private var subtasks: [String] = []
    @State private var newSubtask = ""
    @State private var reminderPreset = "none"
    @State private var loaded = false

    var body: some View {
        Form {
            Section {
                TextField("Titre", text: $title, axis: .vertical).font(.headline)
                TextField("Description / notes", text: $details, axis: .vertical).lineLimit(2...8)
            }
            Section("Classement") {
                Picker("Catégorie", selection: $categoryCode) {
                    Text("Aucune").tag("")
                    ForEach(categories) { Label($0.name, systemImage: $0.icon).tag($0.code) }
                }
                Picker("Dossier", selection: $caseID) {
                    Text("Aucun").tag(UUID?.none)
                    ForEach(cases.filter { $0.status.isOpen || $0.id == caseID }) { Text($0.title).tag(UUID?.some($0.id)) }
                }
                TextField("Liste personnalisée", text: $listName)
                TextField("Personne concernée", text: $person)
            }
            Section("Planification") {
                Picker("Statut", selection: $status) { ForEach(TaskStatus.allCases, id: \.self) { Text($0.label).tag($0) } }
                Picker("Priorité", selection: $priority) { ForEach(Priority.allCases, id: \.self) { Text($0.label).tag($0) } }
                Toggle("Date de début", isOn: $hasStart)
                if hasStart { DatePicker("Début", selection: $startDate, displayedComponents: .date) }
                Toggle("Échéance", isOn: $hasDue)
                if hasDue {
                    Toggle("Avec heure", isOn: $hasTime)
                    DatePicker("Échéance", selection: $dueDate, displayedComponents: hasTime ? [.date, .hourAndMinute] : [.date])
                    Picker("Récurrence", selection: $recurrence) {
                        Text("Aucune").tag("none"); Text("Quotidienne").tag("daily"); Text("Hebdomadaire").tag("weekly"); Text("Mensuelle").tag("monthly")
                    }
                    Picker("Rappel", selection: $reminderPreset) {
                        Text("Aucun nouveau rappel").tag("none")
                        Text("À l'échéance").tag("0")
                        Text("Une heure avant").tag("h-1")
                        Text("La veille").tag("-1")
                        Text("J-3").tag("-3")
                        Text("J-7").tag("-7")
                    }
                }
            }
            Section("Sous-tâches") {
                ForEach(subtasks.indices, id: \.self) { i in
                    TextField("Sous-tâche", text: $subtasks[i])
                }
                .onDelete { subtasks.remove(atOffsets: $0) }
                HStack {
                    TextField("Ajouter une sous-tâche", text: $newSubtask).onSubmit(addSubtask)
                    Button(action: addSubtask) { Image(systemName: "plus.circle.fill") }.disabled(newSubtask.isEmpty)
                }
            }
            if let task {
                Section {
                    LabeledContent("Origine", value: task.origin == .suggested ? "Suggestion de l'analyse" : "Dictée ou saisie")
                    LabeledContent("Créée le", value: task.createdAt.dayTimeFrench)
                    if let done = task.completedAt { LabeledContent("Terminée le", value: done.dayTimeFrench) }
                    Button("Dupliquer") { TaskActions.duplicate(task, context: context); try? context.save(); dismiss() }
                    Button("Supprimer la tâche", role: .destructive) { context.delete(task); try? context.save(); dismiss() }
                }
            }
        }
        .navigationTitle(task == nil ? "Nouvelle tâche" : "Tâche")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer", action: save).disabled(title.trimmingCharacters(in: .whitespaces).isEmpty) }
        }
        .onAppear(perform: load)
    }

    private func addSubtask() {
        let t = newSubtask.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty else { return }
        subtasks.append(t)
        newSubtask = ""
    }

    private func load() {
        guard !loaded else { return }
        loaded = true
        if let t = task {
            title = t.title; details = t.taskDescription; categoryCode = t.category?.code ?? ""
            caseID = t.trainingCase?.id; priority = t.priority; status = t.status
            hasStart = t.startDate != nil; startDate = t.startDate ?? Date()
            hasDue = t.dueDate != nil; dueDate = t.dueDate ?? Date(); hasTime = t.hasDueTime
            person = t.personName ?? ""; listName = t.listName ?? ""; recurrence = t.recurrenceRule ?? "none"
            subtasks = t.subtaskList.map(\.title)
        } else if let presetCase {
            caseID = presetCase.id
            categoryCode = presetCase.category?.code ?? ""
        }
    }

    private func save() {
        let t = task ?? TaskItem(title: title)
        if task == nil { context.insert(t) }
        if task != nil && t.status != status {
            ActivityLogger.log(context, entityID: t.id, type: "task", action: "statut", from: t.status.label, to: status.label)
        }
        let wasDone = t.status == .done
        t.title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        t.taskDescription = details
        t.category = categories.first { $0.code == categoryCode }
        t.trainingCase = caseID.flatMap { id in cases.first { $0.id == id } }
        t.priority = priority
        t.status = status
        t.startDate = hasStart ? startDate : nil
        if hasDue {
            t.dueDate = hasTime ? dueDate : Calendar.current.date(bySettingHour: 18, minute: 0, second: 0, of: dueDate)
        } else { t.dueDate = nil }
        t.hasDueTime = hasDue && hasTime
        t.personName = person.isEmpty ? nil : person
        t.listName = listName.isEmpty ? nil : listName
        t.recurrenceRule = recurrence == "none" ? nil : recurrence
        t.updatedAt = Date()

        // Sous-tâches : on conserve l'état coché des sous-tâches existantes de même titre.
        let previous = Dictionary(t.subtaskList.map { ($0.title, $0.isDone) }, uniquingKeysWith: { a, _ in a })
        for s in t.subtasks ?? [] { context.delete(s) }
        for (i, title) in subtasks.enumerated() where !title.trimmingCharacters(in: .whitespaces).isEmpty {
            let s = SubtaskItem(title: title, sortOrder: i)
            s.isDone = previous[title] ?? false
            s.task = t
            context.insert(s)
        }

        if hasDue, reminderPreset != "none", let due = t.dueDate {
            let profile = profiles.first
            var trigger: Date?
            if reminderPreset == "h-1" { trigger = due.addingTimeInterval(-3600) }
            else if let days = Int(reminderPreset) {
                let day = Calendar.current.date(byAdding: .day, value: days, to: due)!
                trigger = hasTime && days == 0 ? due : Calendar.current.date(bySettingHour: profile?.defaultReminderHour ?? 8,
                                                                                 minute: profile?.defaultReminderMinute ?? 0, second: 0, of: day)
            }
            if let trigger, trigger > Date() {
                let r = ReminderItem(title: t.title, triggerDate: trigger, linkedEntityID: t.id, linkedEntityType: "task")
                r.kindRaw = ReminderKind.relative.rawValue
                r.referenceDate = due
                r.relativeOffsetDays = Int(reminderPreset)
                r.relativeOffsetHours = reminderPreset == "h-1" ? -1 : nil
                r.body = t.trainingCase?.title ?? "Tâche"
                context.insert(r)
            }
        }
        if !wasDone && status == .done {
            TaskActions.spawnNextOccurrenceIfRecurring(t, context: context)
            TaskActions.closeReminders(of: t, context: context)
        }
        ActivityLogger.log(context, entityID: t.id, type: "task", action: task == nil ? "création" : "modification")
        try? context.save()
        Task {
            _ = await NotificationService.shared.requestAuthorization()
            await NotificationService.shared.resync()
        }
        dismiss()
    }
}
