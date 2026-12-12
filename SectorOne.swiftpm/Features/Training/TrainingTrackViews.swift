import SwiftUI
import SwiftData

// Suivis individuels (§20, §21, §23, §24) construits sur les dossiers et les tâches existants :
// une étape (vol, séance, point de checklist) = une tâche du dossier. Aucune duplication de données.
// RAPPEL : outil de SUIVI. Aucune aptitude ni qualification n'est jamais déduite des étapes.

/// Configuration d'un type de suivi.
struct TrackKind {
    let module: AppModule
    let categoryCode: String
    let stepLabel: String          // « Vol », « Étape »
    let defaultSteps: Int
    let newTitle: String
    let disclaimer: String

    static let lineTraining = TrackKind(module: .lineTraining, categoryCode: CategoryCode.lineTraining, stepLabel: "Vol",
                                        defaultSteps: 10, newTitle: "Nouveau suivi d'instruction en ligne",
                                        disclaimer: "Suivi personnel : le nombre de vols et les objectifs dépendent du programme applicable que vous saisissez. L'application ne décide pas de la fin d'instruction.")
    static let plTraining = TrackKind(module: .plTraining, categoryCode: CategoryCode.plTraining, stepLabel: "Étape",
                                      defaultSteps: 6, newTitle: "Nouveau suivi d'instruction PL",
                                      disclaimer: "Terminologie interne PL conservée telle quelle. Les étapes sont celles que vous définissez ; aucune validation automatique.")
    static let evaluation = TrackKind(module: .evaluationFlights, categoryCode: CategoryCode.evaluationFlights, stepLabel: "Vol d'évaluation",
                                      defaultSteps: 5, newTitle: "Nouveau suivi de vols d'évaluation",
                                      disclaimer: "Le nombre de vols requis est configurable. Un pilote n'est jamais déclaré qualifié ou apte sur la base des vols renseignés.")
}

struct TrainingTrackListView: View {
    let kind: TrackKind
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query private var profiles: [UserProfile]
    @State private var showNew = false
    @State private var scope = 0

    private var tracks: [TrainingCase] {
        cases.filter { $0.category?.code == kind.categoryCode && !$0.isInformation }
            .filter { scope == 0 ? $0.status.isOpen : !$0.status.isOpen }
    }

    var body: some View {
        List {
            if kind.module == .evaluationFlights && scope == 0 {
                EvaluationOverview().listRowBackground(Color.clear)
            }
            Section {
                Picker("Affichage", selection: $scope) { Text("En cours").tag(0); Text("Terminés").tag(1) }.pickerStyle(.segmented)
            }
            .listRowBackground(Color.clear)
            if tracks.isEmpty {
                EmptyStateView(icon: kind.module.symbol, title: "Aucun suivi", message: "Créez un suivi par pilote, ou validez un mémo qui en parle.",
                               actionTitle: kind.newTitle) { showNew = true }
                    .listRowBackground(Color.clear)
            }
            ForEach(tracks) { c in
                NavigationLink { TrainingTrackDetail(trainingCase: c, kind: kind) } label: { TrackRow(trainingCase: c, kind: kind) }
            }
            Section { Text(kind.disclaimer).font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                .listRowBackground(Color.clear)
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle(kind.module.title)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNew = true } label: { Image(systemName: "plus") }.accessibilityLabel(kind.newTitle)
            }
        }
        .sheet(isPresented: $showNew) {
            NavigationStack {
                NewTrackForm(kind: kind, defaultSteps: kind.module == .evaluationFlights ? (profiles.first?.evaluationFlightsTotal ?? 5) : kind.defaultSteps)
            }
        }
    }
}

/// Progression d'un suivi : étapes (tâches) terminées / total ; sinon progression déclarée du dossier.
enum TrackProgress {
    static func steps(_ c: TrainingCase) -> [TaskItem] { c.taskList.filter { $0.listName == "STEP" } }
    static func value(_ c: TrainingCase) -> (done: Int, total: Int) {
        let s = steps(c)
        if !s.isEmpty { return (s.filter { $0.status == .done }.count, s.count) }
        return (c.progressCompleted ?? 0, c.progressTotal ?? 0)
    }
}

struct TrackRow: View {
    let trainingCase: TrainingCase
    let kind: TrackKind

    var body: some View {
        let p = TrackProgress.value(trainingCase)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(trainingCase.title).font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary)
                if trainingCase.isDemo { DemoBadge() }
                Spacer()
                StatusBadge(style: trainingCase.status.style, compact: true)
            }
            if p.total > 0 { ProgressBarView(completed: p.done, total: p.total, color: DS.Palette.chartSeries) }
            HStack(spacing: DS.Spacing.m) {
                if let d = trainingCase.eventDate { Label("Début \(d.shortFrench)", systemImage: "calendar") }
                if let next = TrackProgress.steps(trainingCase).first(where: { $0.status.isOpen }) {
                    Label("\(next.title)\(next.dueDate.map { " · \($0.shortFrench)" } ?? " · à programmer")", systemImage: "arrow.right.circle")
                }
            }
            .font(.caption).foregroundStyle(DS.Palette.textSecondary)
        }
        .pointerHover()
    }
}

struct TrainingTrackDetail: View {
    @Bindable var trainingCase: TrainingCase
    let kind: TrackKind
    @Environment(\.modelContext) private var context
    @State private var editingStep: TaskItem?

    var body: some View {
        let steps = TrackProgress.steps(trainingCase)
        let p = TrackProgress.value(trainingCase)
        List {
            Section {
                if p.total > 0 { ProgressBarView(completed: p.done, total: p.total, color: DS.Palette.chartSeries) }
                LabeledContent("Pilote(s)", value: trainingCase.peopleNames.isEmpty ? "—" : trainingCase.peopleNames.joined(separator: ", "))
                if let instr = trainingCase.tags.first(where: { $0.hasPrefix("Instructeur:") }) {
                    LabeledContent("Instructeur", value: String(instr.dropFirst("Instructeur:".count)).trimmingCharacters(in: .whitespaces))
                }
                if let d = trainingCase.eventDate { LabeledContent("Début", value: d.longFrench) }
                StatusBadge(style: trainingCase.status.style)
            }
            Section("\(kind.stepLabel)s") {
                ForEach(steps) { step in
                    Button { editingStep = step } label: {
                        HStack {
                            Image(systemName: step.status == .done ? "checkmark.circle.fill" : step.dueDate != nil ? "calendar" : "circle.dashed")
                                .foregroundStyle(step.status == .done ? DS.Palette.done : step.dueDate != nil ? DS.Palette.scheduled : DS.Palette.textSecondary)
                            VStack(alignment: .leading) {
                                Text(step.title).font(.subheadline).foregroundStyle(DS.Palette.textPrimary)
                                Text(step.status == .done ? "Effectué\(step.completedAt.map { " le \($0.shortFrench)" } ?? "")"
                                     : step.dueDate.map { "Programmé le \($0.shortFrench)" } ?? "À programmer")
                                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                                if !step.taskDescription.isEmpty { Text(step.taskDescription).font(.caption2).foregroundStyle(DS.Palette.textSecondary).lineLimit(2) }
                            }
                            Spacer()
                            if let who = step.personName { Text(who).font(.caption2).foregroundStyle(DS.Palette.textSecondary) }
                        }
                    }
                    .buttonStyle(.plain)
                }
                Button { addStep() } label: { Label("Ajouter \(kind.stepLabel.lowercased()) supplémentaire", systemImage: "plus.circle") }
            }
            Section {
                NavigationLink("Dossier complet (notes, mémos, historique)") { CaseDetailView(trainingCase: trainingCase) }
            } footer: {
                Text(kind.disclaimer)
            }
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle(trainingCase.title)
        .sheet(item: $editingStep) { step in NavigationStack { StepEditor(step: step, trainingCase: trainingCase) } }
    }

    private func addStep() {
        let n = TrackProgress.steps(trainingCase).count + 1
        let t = TaskItem(title: "\(kind.stepLabel) \(n) (supplémentaire)")
        t.listName = "STEP"; t.sortOrder = n; t.trainingCase = trainingCase; t.category = trainingCase.category
        context.insert(t)
        ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: "étape ajoutée", to: t.title)
        try? context.save()
    }
}

/// Édition d'une étape : date, instructeur/évaluateur, statut, commentaires.
struct StepEditor: View {
    @Bindable var step: TaskItem
    let trainingCase: TrainingCase
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var hasDate = false
    @State private var date = Date()
    @State private var done = false
    @State private var who = ""
    @State private var comment = ""

    var body: some View {
        Form {
            Section {
                Toggle("Date programmée", isOn: $hasDate)
                if hasDate { DatePicker("Date", selection: $date, displayedComponents: .date) }
                TextField("Instructeur / évaluateur", text: $who)
                Toggle("Effectué", isOn: $done)
                TextField("Commentaires", text: $comment, axis: .vertical).lineLimit(2...6)
            } footer: {
                Text("« Effectué » indique que l'étape a eu lieu ; ce n'est pas une évaluation de réussite.")
            }
        }
        .navigationTitle(step.title)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer", action: save) }
        }
        .onAppear {
            hasDate = step.dueDate != nil; date = step.dueDate ?? Date(); done = step.status == .done
            who = step.personName ?? ""; comment = step.taskDescription
        }
    }

    private func save() {
        let wasDone = step.status == .done
        step.dueDate = hasDate ? date : nil
        step.personName = who.isEmpty ? nil : who
        step.taskDescription = comment
        step.status = done ? .done : .todo
        if done != wasDone {
            ActivityLogger.log(context, entityID: trainingCase.id, type: "case", action: done ? "étape effectuée" : "étape rouverte", to: step.title)
        }
        let p = TrackProgress.value(trainingCase)
        trainingCase.progressCompleted = p.done
        trainingCase.progressTotal = p.total
        if trainingCase.status == .todo && p.done > 0 { trainingCase.status = .inProgress }
        trainingCase.updatedAt = Date()
        try? context.save()
        dismiss()
    }
}

struct NewTrackForm: View {
    let kind: TrackKind
    let defaultSteps: Int
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var pilot = ""
    @State private var instructor = ""
    @State private var program = ""
    @State private var start = Date()
    @State private var steps = 5
    @State private var alreadyDone = 0

    var body: some View {
        Form {
            Section {
                TextField("Pilote (ex. Cdt Nom)", text: $pilot)
                TextField("Instructeur (facultatif)", text: $instructor)
                TextField("Programme applicable (facultatif)", text: $program)
                DatePicker("Début", selection: $start, displayedComponents: .date)
            }
            Section {
                Stepper("\(kind.stepLabel)s prévus : \(steps)", value: $steps, in: 1...40)
                Stepper("Déjà effectués : \(alreadyDone)", value: $alreadyDone, in: 0...steps)
            } footer: { Text(kind.disclaimer) }
        }
        .navigationTitle(kind.newTitle)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Créer", action: create).disabled(pilot.isEmpty) }
        }
        .onAppear { steps = defaultSteps }
    }

    private func create() {
        let category = context.category(code: kind.categoryCode)
        let c = TrainingCase(title: "\(kind.module.title) – \(pilot)", category: category)
        c.status = alreadyDone > 0 ? .inProgress : .todo
        c.eventDate = start
        c.caseDescription = program.isEmpty ? "" : "Programme : \(program)"
        if !instructor.isEmpty { c.tags = ["Instructeur: \(instructor)"] }
        c.people = [CaseFactory.findOrCreatePerson(pilot, context: context)]
        c.progressCompleted = alreadyDone
        c.progressTotal = steps
        context.insert(c)
        for i in 1...steps {
            let t = TaskItem(title: "\(kind.stepLabel) \(i)")
            t.listName = "STEP"; t.sortOrder = i; t.trainingCase = c; t.category = category
            if i <= alreadyDone { t.status = .done }
            context.insert(t)
        }
        ActivityLogger.log(context, entityID: c.id, type: "case", action: "création du suivi", to: c.title)
        try? context.save()
        dismiss()
    }
}

/// Vue globale de tous les pilotes suivis en vols d'évaluation (§21).
struct EvaluationOverview: View {
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]

    var body: some View {
        let tracks = cases.filter { $0.category?.code == CategoryCode.evaluationFlights && $0.status.isOpen && !$0.isInformation }
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader("Vue globale", icon: "person.3")
            if tracks.isEmpty { Text("Aucun pilote suivi.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary) }
            ForEach(tracks) { c in
                let p = TrackProgress.value(c)
                HStack {
                    Text(c.peopleNames.first ?? c.title).font(.subheadline).lineLimit(1)
                    Spacer()
                    Text("\(p.done)/\(p.total)").font(.subheadline.weight(.semibold)).monospacedDigit()
                }
            }
        }
        .card()
    }
}

// MARK: - Cours au sol (§23)

enum GroundChecklistStore {
    static let key = "groundCourse.checklist.v1"
    static let defaults = ["Confirmer l'instructeur", "Confirmer la salle", "Vérifier les supports", "Valider les participants",
                           "Envoyer les informations", "Récupérer les documents"]
    static func load() -> [String] { UserDefaults.standard.stringArray(forKey: key) ?? defaults }
    static func save(_ items: [String]) { UserDefaults.standard.set(items, forKey: key) }
}

struct GroundCoursesView: View {
    @Query(sort: \TrainingCase.eventDate) private var cases: [TrainingCase]
    @State private var showNew = false
    @State private var showTemplate = false

    var body: some View {
        let courses = cases.filter { $0.category?.code == CategoryCode.groundCourses && !$0.isInformation }
        List {
            if courses.isEmpty {
                EmptyStateView(icon: "graduationcap", title: "Aucun cours", message: "Programmez un cours : une checklist d'organisation est créée automatiquement.",
                               actionTitle: "Nouveau cours") { showNew = true }
                    .listRowBackground(Color.clear)
            }
            ForEach(courses) { c in
                NavigationLink { CaseDetailView(trainingCase: c) } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(c.title).font(.subheadline.weight(.semibold))
                            Spacer()
                            StatusBadge(style: c.status.style, compact: true)
                        }
                        let items = c.taskList.filter { $0.listName == "CHECKLIST" }
                        if !items.isEmpty {
                            ProgressBarView(completed: items.filter { $0.status == .done }.count, total: items.count, color: DS.Palette.chartSeries)
                        }
                        if let d = c.eventDate { Label(c.hasEventTime ? d.dayTimeFrench : d.longFrench, systemImage: "calendar").font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                    }
                }
            }
            Section {
                Text("La checklist est une aide à l'organisation, pas une exigence réglementaire.").font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .listRowBackground(Color.clear)
        }
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Cours au sol")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Nouveau cours", systemImage: "plus") { showNew = true }
                    Button("Modèle de checklist", systemImage: "checklist") { showTemplate = true }
                } label: { Image(systemName: "plus") }
            }
        }
        .sheet(isPresented: $showNew) { NavigationStack { NewGroundCourseForm() } }
        .sheet(isPresented: $showTemplate) { NavigationStack { ChecklistTemplateEditor() } }
    }
}

struct NewGroundCourseForm: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var type = "CRM"
    @State private var date = Date()
    @State private var duration = 4
    @State private var instructor = ""
    @State private var location = ""
    @State private var items = GroundChecklistStore.load()
    private let types = ["CRM", "SSP", "SOP", "Marchandises dangereuses", "Sûreté", "RNP", "LVP", "Cold Weather", "GRF", "BRNAV", "Formation technique", "Autre"]

    var body: some View {
        Form {
            Section {
                Picker("Type", selection: $type) { ForEach(types, id: \.self) { Text($0).tag($0) } }
                TextField("Intitulé (facultatif)", text: $title)
                DatePicker("Date et heure", selection: $date)
                Stepper("Durée : \(duration) h", value: $duration, in: 1...12)
                TextField("Instructeur", text: $instructor)
                TextField("Lieu / salle", text: $location)
            }
            Section("Checklist d'organisation") {
                ForEach(items.indices, id: \.self) { i in TextField("Point", text: $items[i]) }
                    .onDelete { items.remove(atOffsets: $0) }
                Button("Ajouter un point") { items.append("") }
            }
        }
        .navigationTitle("Nouveau cours")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Créer", action: create) }
        }
    }

    private func create() {
        let category = context.category(code: CategoryCode.groundCourses)
        let name = title.isEmpty ? "Cours \(type)" : title
        let c = TrainingCase(title: name, category: category)
        c.subcategoryName = type
        c.status = .scheduled
        c.eventDate = date
        c.hasEventTime = true
        c.caseDescription = [instructor.isEmpty ? nil : "Instructeur : \(instructor)", location.isEmpty ? nil : "Lieu : \(location)"].compactMap { $0 }.joined(separator: "\n")
        context.insert(c)
        let e = AgendaEvent(title: name, kind: .groundCourse, startDate: date, isAllDay: false)
        e.endDate = date.addingTimeInterval(Double(duration) * 3600)
        e.location = location
        e.category = category
        e.trainingCase = c
        context.insert(e)
        for (i, item) in items.enumerated() where !item.trimmingCharacters(in: .whitespaces).isEmpty {
            let t = TaskItem(title: item)
            t.listName = "CHECKLIST"; t.sortOrder = i; t.trainingCase = c; t.category = category
            t.dueDate = Calendar.current.date(byAdding: .day, value: -2, to: date)
            context.insert(t)
        }
        ActivityLogger.log(context, entityID: c.id, type: "case", action: "cours programmé", to: name)
        try? context.save()
        dismiss()
    }
}

struct ChecklistTemplateEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State private var items = GroundChecklistStore.load()

    var body: some View {
        Form {
            Section {
                ForEach(items.indices, id: \.self) { i in TextField("Point", text: $items[i]) }
                    .onDelete { items.remove(atOffsets: $0) }
                    .onMove { items.move(fromOffsets: $0, toOffset: $1) }
                Button("Ajouter un point") { items.append("") }
            } footer: { Text("Modèle utilisé pour chaque nouveau cours. Les cours existants ne sont pas modifiés.") }
            Section { Button("Restaurer le modèle initial") { items = GroundChecklistStore.defaults } }
        }
        .navigationTitle("Modèle de checklist")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Enregistrer") { GroundChecklistStore.save(items.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }); dismiss() }
            }
        }
    }
}

// MARK: - Projets (§24) : Kanban + chronologie

struct ProjectsView: View {
    @Query(sort: \TrainingCase.dueDate) private var cases: [TrainingCase]
    @Environment(\.modelContext) private var context
    @State private var mode = 0
    @State private var showNew = false
    private struct Column: Identifiable { let id: String; let statuses: [CaseStatus] }
    private let columns: [Column] = [Column(id: "À faire", statuses: [.todo, .toProcess, .draft]), Column(id: "En cours", statuses: [.inProgress, .scheduled]),
                                     Column(id: "En attente", statuses: [.waitingResponse, .waitingConfirmation, .waitingValidation, .toFollowUp, .blocked, .toReschedule]),
                                     Column(id: "Terminé", statuses: [.done])]

    var body: some View {
        let projects = cases.filter { $0.category?.code == CategoryCode.projects && !$0.isInformation && $0.status != .archived && $0.status != .cancelled }
        VStack(spacing: 0) {
            Picker("Vue", selection: $mode) { Text("Kanban").tag(0); Text("Chronologie").tag(1) }
                .pickerStyle(.segmented).padding(DS.Spacing.m)
            if mode == 0 {
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: DS.Spacing.m) {
                        ForEach(columns) { col in
                            let items = projects.filter { col.statuses.contains($0.status) }
                            VStack(alignment: .leading, spacing: DS.Spacing.s) {
                                Text("\(col.id) (\(items.count))").font(.headline).foregroundStyle(DS.Palette.textPrimary)
                                ForEach(items) { p in
                                    NavigationLink { CaseDetailView(trainingCase: p) } label: { projectCard(p) }
                                        .buttonStyle(.plain)
                                        .draggable(p.id.uuidString)
                                }
                                Spacer(minLength: 40)
                            }
                            .padding(DS.Spacing.m)
                            .frame(width: 270, alignment: .topLeading)
                            .frame(maxHeight: .infinity, alignment: .top)
                            .background(DS.Palette.backgroundSecondary.opacity(0.6), in: RoundedRectangle(cornerRadius: DS.Radius.l))
                            .dropDestination(for: String.self) { ids, _ in
                                for id in ids { if let p = projects.first(where: { $0.id.uuidString == id }), let target = col.statuses.first {
                                    ActivityLogger.log(context, entityID: p.id, type: "case", action: "statut", from: p.status.label, to: target.label)
                                    p.status = target
                                } }
                                try? context.save()
                                return true
                            }
                        }
                    }
                    .padding(DS.Spacing.m)
                }
            } else {
                List {
                    ForEach(projects.sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }) { p in
                        NavigationLink { CaseDetailView(trainingCase: p) } label: {
                            HStack {
                                Text(p.dueDate?.shortFrench ?? "—").font(.caption.weight(.semibold)).monospacedDigit().frame(width: 60, alignment: .leading)
                                VStack(alignment: .leading) {
                                    Text(p.title).font(.subheadline)
                                    let s = p.taskList
                                    if !s.isEmpty { ProgressBarView(completed: s.filter { $0.status == .done }.count, total: s.count, color: DS.Palette.chartSeries) }
                                }
                            }
                        }
                    }
                }
                .scrollContentBackground(.hidden)
            }
        }
        .screenBackground()
        .navigationTitle("Projets")
        .toolbar { ToolbarItem(placement: .primaryAction) { Button { showNew = true } label: { Image(systemName: "plus") }.accessibilityLabel("Nouveau projet") } }
        .sheet(isPresented: $showNew) { NavigationStack { CaseEditorView(trainingCase: nil, presetCategory: context.category(code: CategoryCode.projects)) } }
    }

    private func projectCard(_ p: TrainingCase) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(p.title).font(.subheadline.weight(.medium)).foregroundStyle(DS.Palette.textPrimary).multilineTextAlignment(.leading)
            let s = p.taskList
            if !s.isEmpty { ProgressBarView(completed: s.filter { $0.status == .done }.count, total: s.count, color: DS.Palette.chartSeries) }
            if let d = p.dueDate { Label(d.shortFrench, systemImage: "flag").font(.caption).foregroundStyle(p.isOverdue ? DS.Palette.urgent : DS.Palette.textSecondary) }
        }
        .card(padding: DS.Spacing.m)
    }
}
