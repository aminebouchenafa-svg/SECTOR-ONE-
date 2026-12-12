import SwiftUI
import SwiftData
import UniformTypeIdentifiers

extension SimSessionStatus {
    var style: StatusStyle {
        switch self {
        case .scheduled: return StatusStyle(label: label, icon: "calendar", color: DS.Palette.scheduled)
        case .swapRequested, .swapPending: return StatusStyle(label: label, icon: "arrow.left.arrow.right", color: DS.Palette.waiting)
        case .swapConfirmed: return StatusStyle(label: label, icon: "arrow.left.arrow.right.circle.fill", color: DS.Palette.done)
        case .cancelled: return StatusStyle(label: label, icon: "xmark.circle", color: DS.Palette.archived)
        case .postponed: return StatusStyle(label: label, icon: "clock.arrow.circlepath", color: DS.Palette.soon)
        case .toReschedule: return StatusStyle(label: label, icon: "calendar.badge.exclamationmark", color: DS.Palette.soon)
        case .done: return StatusStyle(label: label, icon: "checkmark.circle.fill", color: DS.Palette.done)
        }
    }
}

/// Module Simulateur (§19) : planning (créneaux S1–S5), permutations, suivi QT, dossiers.
struct SimulatorView: View {
    enum Tab: String, CaseIterable { case planning = "Planning", swaps = "Permutations", qt = "Suivi QT", cases = "Dossiers" }
    @State private var tab: Tab = .planning

    var body: some View {
        VStack(spacing: 0) {
            Picker("Vue", selection: $tab) { ForEach(Tab.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                .pickerStyle(.segmented)
                .padding(.horizontal, DS.Spacing.l)
                .padding(.vertical, DS.Spacing.s)
            switch tab {
            case .planning: SimPlanningView()
            case .swaps: SimSwapsView()
            case .qt: QTProgressView()
            case .cases: CasesListView(filter: .category(CategoryCode.simulator))
            }
        }
        .screenBackground()
        .navigationTitle("Simulateur")
    }
}

// MARK: - Planning

struct SimPlanningView: View {
    @Query(sort: [SortDescriptor(\SimSessionRecord.day), SortDescriptor(\SimSessionRecord.slot)]) private var sessions: [SimSessionRecord]
    @Environment(\.modelContext) private var context
    @State private var weekStart = Calendar.current.dateInterval(of: .weekOfYear, for: Date())?.start ?? Date()
    @State private var showImporter = false
    @State private var importBatch: SimImportBatch?
    @State private var editing: SimSessionRecord?
    @State private var showNew = false
    @State private var message: String?
    private let cal = Calendar.current

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.m) {
                HStack {
                    Button { weekStart = cal.date(byAdding: .weekOfYear, value: -1, to: weekStart)! } label: { Image(systemName: "chevron.left") }
                        .accessibilityLabel("Semaine précédente")
                    Spacer()
                    Text("Semaine du \(weekStart.shortFrench)").font(.headline)
                    Spacer()
                    Button { weekStart = cal.date(byAdding: .weekOfYear, value: 1, to: weekStart)! } label: { Image(systemName: "chevron.right") }
                        .accessibilityLabel("Semaine suivante")
                }
                HStack {
                    Button { showNew = true } label: { Label("Séance", systemImage: "plus") }.buttonStyle(.bordered)
                    Button { showImporter = true } label: { Label("Importer un planning (CSV)", systemImage: "square.and.arrow.down") }.buttonStyle(.bordered)
                }
                .font(.subheadline)
                ForEach(0..<7, id: \.self) { offset in
                    let day = cal.date(byAdding: .day, value: offset, to: weekStart)!
                    let daySessions = sessions.filter { cal.isDate($0.day, inSameDayAs: day) }
                    VStack(alignment: .leading, spacing: DS.Spacing.s) {
                        Text(day.formatted(.dateTime.weekday(.wide).day().month().locale(Locale(identifier: "fr_FR"))).capitalized)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(cal.isDateInToday(day) ? DS.Palette.accent : DS.Palette.textPrimary)
                        if daySessions.isEmpty {
                            Text("—").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                        }
                        ForEach(daySessions) { s in
                            Button { editing = s } label: { SimSessionRow(session: s) }.buttonStyle(.plain)
                        }
                    }
                    .card(padding: DS.Spacing.m)
                }
                Text("Planning personnel de suivi : il ne remplace pas la programmation officielle.")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .padding(DS.Spacing.l)
        }
        .fileImporter(isPresented: $showImporter, allowedContentTypes: [.commaSeparatedText, .plainText, .text]) { result in
            guard case .success(let url) = result else { return }
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url), let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else {
                message = "Fichier illisible."; return
            }
            let entries = SimPlanningImporter.parse(text, reference: DayDate(date: Date(), timeZone: .current))
            if entries.isEmpty { message = "Aucune séance reconnue. Format attendu : pour chaque jour, une ligne « JOUR ; date ; instructeur S1 ; S2… » puis une ligne « ; ; séance S1 ; S2… »." }
            else { importBatch = SimImportBatch(entries: entries) }
        }
        .sheet(item: $importBatch) { batch in
            NavigationStack { SimImportPreview(entries: batch.entries) { commit($0) } }
        }
        .sheet(item: $editing) { s in NavigationStack { SimSessionEditor(session: s) } }
        .sheet(isPresented: $showNew) { NavigationStack { SimSessionEditor(session: nil, defaultDay: weekStart) } }
        .alert("Planning", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) {
            Button("OK") { message = nil }
        } message: { Text(message ?? "") }
    }

    /// Ajoute les séances absentes (même jour + créneau + code) ; ne modifie ni ne supprime l'existant.
    private func commit(_ entries: [SimPlanningImporter.Entry]) {
        var added = 0
        for e in entries {
            let date = e.day.date(hour: 12, timeZone: .current)
            let exists = sessions.contains { cal.isDate($0.day, inSameDayAs: date) && $0.slot == e.slot && $0.codeRaw == e.code.raw }
            guard !exists else { continue }
            context.insert(SimSessionRecord(day: date, slot: e.slot, code: e.code, instructor: e.instructor))
            added += 1
        }
        ActivityLogger.log(context, entityID: UUID(), type: "simulator", action: "import planning", to: "\(added) séance(s) ajoutée(s)")
        try? context.save()
        message = "\(added) séance(s) ajoutée(s). Les séances déjà présentes n'ont pas été modifiées."
        if let first = entries.map(\.day).min() { weekStart = cal.dateInterval(of: .weekOfYear, for: first.date(timeZone: .current))?.start ?? weekStart }
    }
}

struct SimImportBatch: Identifiable {
    let id = UUID()
    let entries: [SimPlanningImporter.Entry]
}

struct SimSessionRow: View {
    let session: SimSessionRecord
    private var slot: SimSlot? { SimSlot.defaults.first { $0.id == session.slot } }

    var body: some View {
        HStack(alignment: .top, spacing: DS.Spacing.m) {
            VStack(spacing: 2) {
                Text("S\(session.slot)").font(.caption.weight(.bold)).foregroundStyle(DS.Palette.accent)
                if let slot { Text(slot.start).font(.caption2).foregroundStyle(DS.Palette.textSecondary).monospacedDigit() }
            }
            .frame(width: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.medium)).foregroundStyle(DS.Palette.textPrimary)
                    .strikethrough(session.status == .cancelled)
                HStack(spacing: DS.Spacing.s) {
                    Text(session.kind.label)
                    if !session.instructor.isEmpty { Label(session.instructor, systemImage: "person.badge.shield.checkmark") }
                }
                .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer(minLength: 0)
            if session.status != .scheduled { StatusBadge(style: session.status.style, compact: true) }
            if session.isDemo { DemoBadge() }
        }
        .contentShape(Rectangle())
        .pointerHover()
        .accessibilityElement(children: .combine)
    }

    private var title: String {
        if let crew = session.crewNumber {
            return "Équipage QT \(crew) · \(session.kind.label)\(session.lesson.map { " \($0)" } ?? "")"
        }
        if !session.participants.isEmpty { return session.participants.joined(separator: " + ") }
        return session.codeRaw
    }
}

struct SimImportPreview: View {
    let entries: [SimPlanningImporter.Entry]
    let onConfirm: ([SimPlanningImporter.Entry]) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        List {
            Section {
                ForEach(SimSessionKind.allCases, id: \.self) { k in
                    let n = entries.filter { $0.code.kind == k }.count
                    if n > 0 { LabeledContent(k.label, value: "\(n)") }
                }
            } footer: { Text("Seules les séances absentes seront ajoutées ; rien n'est modifié ni supprimé.") }
            Section("\(entries.count) séance(s)") {
                ForEach(Array(entries.enumerated()), id: \.offset) { _, e in
                    VStack(alignment: .leading) {
                        Text("\(e.day.frenchShort) · S\(e.slot) · \(e.code.raw)").font(.subheadline)
                        if let i = e.instructor { Text(i).font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                    }
                }
            }
        }
        .navigationTitle("Relecture du planning")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Importer") { onConfirm(entries); dismiss() } }
        }
    }
}

struct SimSessionEditor: View {
    let session: SimSessionRecord?
    var defaultDay: Date = Date()
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: [SortDescriptor(\SimSessionRecord.day)]) private var all: [SimSessionRecord]
    @State private var day = Date()
    @State private var slot = 1
    @State private var code = ""
    @State private var instructor = ""
    @State private var status: SimSessionStatus = .scheduled
    @State private var reason = ""
    @State private var notes = ""
    @State private var swapTarget: UUID?

    var body: some View {
        Form {
            Section("Séance") {
                DatePicker("Date", selection: $day, displayedComponents: .date)
                Picker("Créneau", selection: $slot) {
                    ForEach(SimSlot.defaults) { s in Text("S\(s.id) · \(s.start)–\(s.end)").tag(s.id) }
                }
                TextField("Séance (ex. PEQ 35 FBS 2, CDB:X+FO:Y)", text: $code)
                TextField("Instructeur", text: $instructor)
                if let parsed = SimSessionCode.parse(code) {
                    LabeledContent("Type lu", value: parsed.kind.label + (parsed.lesson.map { " \($0)" } ?? "") + (parsed.crewNumber.map { " · équipage \($0)" } ?? ""))
                }
            }
            Section("Statut") {
                Picker("Statut", selection: $status) { ForEach(SimSessionStatus.allCases, id: \.self) { Text($0.label).tag($0) } }
                TextField("Motif de modification", text: $reason)
                TextField("Notes", text: $notes, axis: .vertical)
            }
            if let session {
                swapSection(session)
                Section { Button("Supprimer la séance", role: .destructive) { context.delete(session); try? context.save(); dismiss() } }
            }
        }
        .navigationTitle(session == nil ? "Nouvelle séance" : "Séance")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer", action: save).disabled(code.isEmpty) }
        }
        .onAppear {
            if let s = session {
                day = s.day; slot = s.slot; code = s.codeRaw; instructor = s.instructor; status = s.status
                reason = s.changeReason; notes = s.notes; swapTarget = s.swapWithID
            } else { day = defaultDay }
        }
    }

    /// Permutation : la séance initiale n'est échangée qu'après les confirmations.
    @ViewBuilder
    private func swapSection(_ s: SimSessionRecord) -> some View {
        Section {
            if let targetID = s.swapWithID, let other = all.first(where: { $0.id == targetID }) {
                LabeledContent("Avec", value: "\(other.day.shortFrench) · S\(other.slot) · \(other.codeRaw)")
                if let at = s.swapRequestedAt { LabeledContent("Demandée le", value: at.shortFrench) }
                Toggle("Instructeur disponible", isOn: Binding(get: { s.swapInstructorAvailable }, set: { s.swapInstructorAvailable = $0; mark(s, other) }))
                Toggle("Confirmée par la programmation", isOn: Binding(get: { s.swapProgrammingConfirmed }, set: { s.swapProgrammingConfirmed = $0; mark(s, other) }))
                Toggle("Confirmée par les personnes concernées", isOn: Binding(get: { s.swapCrewConfirmed }, set: { s.swapCrewConfirmed = $0; mark(s, other) }))
                Button("Appliquer la permutation") { applySwap(s, other) }
                    .disabled(!(s.swapProgrammingConfirmed && s.swapCrewConfirmed) || s.status == .swapConfirmed)
                Button("Annuler la demande", role: .destructive) { cancelSwap(s, other) }
            } else {
                Picker("Permuter avec", selection: $swapTarget) {
                    Text("—").tag(UUID?.none)
                    ForEach(all.filter { $0.id != s.id && $0.status == .scheduled && $0.day >= Calendar.current.startOfDay(for: Date()) }) { o in
                        Text("\(o.day.shortFrench) · S\(o.slot) · \(o.codeRaw)").tag(UUID?.some(o.id))
                    }
                }
                Button("Demander la permutation") { requestSwap(s) }.disabled(swapTarget == nil)
            }
        } header: {
            Text("Permutation")
        } footer: {
            Text("Les deux séances restent inchangées tant que la permutation n'est pas appliquée. L'historique est conservé.")
        }
    }

    private func requestSwap(_ s: SimSessionRecord) {
        guard let id = swapTarget, let other = all.first(where: { $0.id == id }) else { return }
        for x in [s, other] {
            x.swapRequestedAt = Date(); x.status = .swapRequested
            x.swapInstructorAvailable = false; x.swapProgrammingConfirmed = false; x.swapCrewConfirmed = false
        }
        s.swapWithID = other.id; other.swapWithID = s.id
        ActivityLogger.log(context, entityID: s.id, type: "simulator", action: "permutation demandée", to: "\(s.codeRaw) ↔ \(other.codeRaw)")
        try? context.save()
    }

    private func mark(_ s: SimSessionRecord, _ other: SimSessionRecord) {
        other.swapInstructorAvailable = s.swapInstructorAvailable
        other.swapProgrammingConfirmed = s.swapProgrammingConfirmed
        other.swapCrewConfirmed = s.swapCrewConfirmed
        let st: SimSessionStatus = (s.swapInstructorAvailable || s.swapProgrammingConfirmed || s.swapCrewConfirmed) ? .swapPending : .swapRequested
        s.status = st; other.status = st
        try? context.save()
    }

    /// Échange des occupants des deux créneaux, après confirmations ; historique de l'état initial.
    private func applySwap(_ s: SimSessionRecord, _ other: SimSessionRecord) {
        ActivityLogger.log(context, entityID: s.id, type: "simulator", action: "permutation appliquée",
                           from: "\(s.day.shortFrench) S\(s.slot) : \(s.codeRaw) | \(other.day.shortFrench) S\(other.slot) : \(other.codeRaw)",
                           to: "\(s.day.shortFrench) S\(s.slot) : \(other.codeRaw) | \(other.day.shortFrench) S\(other.slot) : \(s.codeRaw)")
        let a = (s.codeRaw, s.kindRaw, s.crewNumber, s.lesson, s.participants)
        s.codeRaw = other.codeRaw; s.kindRaw = other.kindRaw; s.crewNumber = other.crewNumber; s.lesson = other.lesson; s.participants = other.participants
        other.codeRaw = a.0; other.kindRaw = a.1; other.crewNumber = a.2; other.lesson = a.3; other.participants = a.4
        s.status = .swapConfirmed; other.status = .swapConfirmed
        try? context.save()
        dismiss()
    }

    private func cancelSwap(_ s: SimSessionRecord, _ other: SimSessionRecord) {
        for x in [s, other] { x.swapWithID = nil; x.status = .scheduled; x.swapRequestedAt = nil }
        ActivityLogger.log(context, entityID: s.id, type: "simulator", action: "permutation annulée")
        try? context.save()
    }

    private func save() {
        guard let parsed = SimSessionCode.parse(code) else { return }
        let s = session ?? SimSessionRecord(day: day, slot: slot, code: parsed, instructor: instructor)
        if session == nil { context.insert(s) }
        if let old = session, old.status != status {
            ActivityLogger.log(context, entityID: s.id, type: "simulator", action: "statut", from: old.status.label, to: status.label)
        }
        s.day = day; s.slot = slot; s.codeRaw = parsed.raw; s.kindRaw = parsed.kind.rawValue
        s.crewNumber = parsed.crewNumber; s.lesson = parsed.lesson; s.participants = parsed.participants
        s.instructor = instructor; s.status = status; s.changeReason = reason; s.notes = notes
        try? context.save()
        dismiss()
    }
}

// MARK: - Permutations

struct SimSwapsView: View {
    @Query(sort: [SortDescriptor(\SimSessionRecord.day)]) private var sessions: [SimSessionRecord]
    @State private var editing: SimSessionRecord?

    var body: some View {
        let swaps = sessions.filter { $0.swapWithID != nil && [.swapRequested, .swapPending, .swapConfirmed].contains($0.status) }
        List {
            if swaps.isEmpty {
                EmptyStateView(icon: "arrow.left.arrow.right", title: "Aucune permutation", message: "Ouvrez une séance du planning pour demander une permutation.")
                    .listRowBackground(Color.clear)
            }
            ForEach(swaps) { s in
                Button { editing = s } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        SimSessionRow(session: s)
                        HStack(spacing: DS.Spacing.m) {
                            check(s.swapInstructorAvailable, "Instructeur")
                            check(s.swapProgrammingConfirmed, "Programmation")
                            check(s.swapCrewConfirmed, "Personnes")
                        }
                        .font(.caption)
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .scrollContentBackground(.hidden)
        .sheet(item: $editing) { s in NavigationStack { SimSessionEditor(session: s) } }
    }

    private func check(_ ok: Bool, _ label: String) -> some View {
        Label(label, systemImage: ok ? "checkmark.circle.fill" : "circle")
            .foregroundStyle(ok ? DS.Palette.done : DS.Palette.textSecondary)
            .accessibilityLabel("\(label) : \(ok ? "confirmé" : "en attente")")
    }
}

// MARK: - Suivi QT

/// Progression des équipages en qualification de type, d'après les séances du planning.
/// Un SUIVI : aucune étape n'est déclarée réussie, aucun pilote n'est déclaré qualifié.
struct QTProgressView: View {
    @Query(sort: [SortDescriptor(\SimSessionRecord.day)]) private var sessions: [SimSessionRecord]

    var body: some View {
        let today = DayDate(date: Date(), timeZone: .current)
        let coded = sessions.filter { $0.status != .cancelled }.compactMap { s -> (day: DayDate, code: SimSessionCode)? in
            guard let c = SimSessionCode.parse(s.codeRaw) else { return nil }
            return (DayDate(date: s.day, timeZone: .current), c)
        }
        let crews = Array(Set(coded.compactMap(\.code.crewNumber))).sorted()
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.m) {
                if crews.isEmpty {
                    EmptyStateView(icon: "graduationcap", title: "Aucun équipage QT", message: "Les séances « PEQ n … » du planning apparaissent ici.")
                }
                ForEach(crews, id: \.self) { crew in
                    let p = QTSyllabus.progress(sessions: coded, crew: crew, today: today)
                    VStack(alignment: .leading, spacing: DS.Spacing.s) {
                        HStack {
                            Text("Équipage QT \(crew)").font(.headline).foregroundStyle(DS.Palette.textPrimary)
                            Spacer()
                            if let next = p.next {
                                Text("Prochaine étape : \(next.title)\(p.planned[next.id].map { " · \($0.frenchShort)" } ?? " (non programmée)")")
                                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                            }
                        }
                        ProgressBarView(completed: p.completedCount, total: QTSyllabus.steps.count, color: DS.Palette.chartSeries)
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 64), spacing: 6)], spacing: 6) {
                            ForEach(QTSyllabus.steps) { step in
                                let date = p.planned[step.id]
                                let past = date.map { $0 < today } ?? false
                                VStack(spacing: 2) {
                                    Image(systemName: past ? "checkmark.circle.fill" : date != nil ? "calendar" : "circle.dashed")
                                        .foregroundStyle(past ? DS.Palette.done : date != nil ? DS.Palette.scheduled : DS.Palette.textSecondary)
                                    Text(step.title).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.7)
                                    Text(date?.frenchShort.prefix(5).description ?? "—").font(.caption2).foregroundStyle(DS.Palette.textSecondary)
                                }
                                .padding(4)
                                .frame(maxWidth: .infinity)
                                .background(DS.Palette.backgroundSecondary, in: RoundedRectangle(cornerRadius: 8))
                                .accessibilityElement(children: .ignore)
                                .accessibilityLabel("\(step.title) : \(past ? "séance passée" : date != nil ? "programmée" : "non programmée")")
                            }
                        }
                    }
                    .card()
                }
                Text("Étapes selon \(QTSyllabus.source). « Séance passée » signifie programmée à une date passée — pas une validation.")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .padding(DS.Spacing.l)
        }
    }
}
