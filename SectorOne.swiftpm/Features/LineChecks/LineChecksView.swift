import SwiftUI
import SwiftData
import UniformTypeIdentifiers

// MARK: - Règle de validité (validée par l'utilisateur)

enum LineCheckRuleStore {
    static let key = "lineCheck.rule.v1"
    static func load() -> LineCheckRule {
        guard let d = UserDefaults.standard.data(forKey: key), let r = try? JSONDecoder().decode(LineCheckRule.self, from: d) else { return LineCheckRule() }
        return r
    }
    static func save(_ r: LineCheckRule) {
        if let d = try? JSONEncoder().encode(r) { UserDefaults.standard.set(d, forKey: key) }
    }
}

extension LineCheckStatus {
    var style: StatusStyle {
        switch self {
        case .done: return StatusStyle(label: label, icon: "checkmark.circle.fill", color: DS.Palette.done)
        case .scheduled: return StatusStyle(label: label, icon: "calendar", color: DS.Palette.scheduled)
        case .toReschedule: return StatusStyle(label: label, icon: "arrow.uturn.forward.circle", color: DS.Palette.soon)
        case .notReceived: return StatusStyle(label: label, icon: "doc.badge.ellipsis", color: DS.Palette.urgent)
        case .toVerify: return StatusStyle(label: label, icon: "questionmark.circle", color: DS.Palette.archived)
        case .toSchedule: return StatusStyle(label: label, icon: "calendar.badge.plus", color: DS.Palette.waiting)
        }
    }
}

// MARK: - Écran principal

/// Suivi des contrôles en ligne (§22) : vos codes (OK, date, PP, « LC pas »), filtres,
/// échéance calculée selon une règle QUE VOUS VALIDEZ, import CSV avec relecture.
struct LineChecksView: View {
    enum Filter: String, CaseIterable, Identifiable {
        case all = "Tous", toSchedule = "À programmer", scheduled = "Programmés", done = "Effectués",
             toReschedule = "À reprogrammer", notReceived = "Non reçus", toVerify = "À vérifier", dueSoon = "Échéances proches"
        var id: String { rawValue }
    }

    @Query(sort: \LineCheckRecord.name) private var records: [LineCheckRecord]
    @Environment(\.modelContext) private var context
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var filter: Filter = .all
    @State private var population: String = "Tous"
    @State private var search = ""
    @State private var rule = LineCheckRuleStore.load()
    @State private var showImporter = false
    @State private var importBatch: ImportBatch?
    @State private var editing: LineCheckRecord?
    @State private var showNew = false
    @State private var importError: String?

    private let tz = TimeZone.current
    private var today: DayDate { DayDate(date: Date(), timeZone: tz) }

    /// Échéance réglementaire calculée — uniquement si la règle a été validée.
    func expiry(_ r: LineCheckRecord) -> DayDate? {
        guard rule.validatedByUser, let last = r.lastCheck else { return nil }
        return rule.expiry(afterCheckOn: DayDate(date: last, timeZone: tz))
    }

    private var filtered: [LineCheckRecord] {
        records.filter { r in
            if population != "Tous" && r.populationRaw != population { return false }
            if !search.isEmpty && !TextNormalizer.fuzzyContains(r.name + " " + (r.employeeNumber ?? "") + " " + (r.base ?? ""), query: search) { return false }
            switch filter {
            case .all: return true
            case .toSchedule: return r.status == .toSchedule
            case .scheduled: return r.status == .scheduled
            case .done: return r.status == .done
            case .toReschedule: return r.status == .toReschedule
            case .notReceived: return r.status == .notReceived
            case .toVerify: return r.status == .toVerify
            case .dueSoon:
                guard let e = expiry(r) else { return false }
                return today.days(until: e) <= 60
            }
        }
    }

    var body: some View {
        List {
            summarySection
            ruleSection
            Section {
                Picker("Population", selection: $population) {
                    Text("Tous").tag("Tous"); Text("CDB").tag("CDB"); Text("FO").tag("FO")
                }
                .pickerStyle(.segmented)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        ForEach(Filter.allCases) { f in
                            Button(f.rawValue) { filter = f }
                                .font(.caption.weight(.medium))
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(filter == f ? DS.Palette.accent.opacity(0.18) : DS.Palette.card, in: Capsule())
                                .overlay(Capsule().strokeBorder(filter == f ? DS.Palette.accent : DS.Palette.border))
                                .buttonStyle(.plain)
                        }
                    }
                }
            }
            .listRowBackground(Color.clear)

            Section("\(filtered.count) pilote(s)") {
                if filtered.isEmpty {
                    EmptyStateView(icon: "checkmark.seal", title: "Aucun contrôle", message: "Importez votre tableau (CSV) ou ajoutez un pilote.",
                                   actionTitle: "Importer un CSV") { showImporter = true }
                }
                ForEach(filtered) { r in
                    Button { editing = r } label: { LineCheckRow_(record: r, expiry: expiry(r), today: today) }
                        .buttonStyle(.plain)
                        .swipeActions(edge: .leading) {
                            Button("Effectué") { markDone(r) }.tint(DS.Palette.done)
                        }
                        .swipeActions(edge: .trailing) {
                            Button("PP") { r.status = .toReschedule; save(r, "à reprogrammer") }.tint(DS.Palette.soon)
                            Button("Non reçu") { r.status = .notReceived; save(r, "LC non reçu") }.tint(DS.Palette.urgent)
                        }
                }
            }
        }
        .searchable(text: $search, prompt: "Nom, matricule, base")
        .scrollContentBackground(.hidden)
        .screenBackground()
        .navigationTitle("Line Checks")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Ajouter un pilote", systemImage: "person.badge.plus") { showNew = true }
                    Button("Importer un tableau (CSV)", systemImage: "square.and.arrow.down") { showImporter = true }
                    ShareLink(item: exportCSV(), preview: SharePreview("Suivi Line Checks.csv")) {
                        Label("Exporter en CSV", systemImage: "square.and.arrow.up")
                    }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .fileImporter(isPresented: $showImporter, allowedContentTypes: [.commaSeparatedText, .plainText, .text]) { result in
            switch result {
            case .success(let url):
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                guard let data = try? Data(contentsOf: url),
                      let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else {
                    importError = "Fichier illisible."; return
                }
                let rows = LineCheckCSVImporter.parse(text, reference: today)
                if rows.isEmpty { importError = "Aucune ligne reconnue. Colonnes attendues : N° ; Matricule ; Nom et prénom ; Base ; Dernier LC ; Date LC / prévue ; Statut ; Observation." }
                else { importBatch = ImportBatch(rows: rows) }
            case .failure(let e): importError = e.localizedDescription
            }
        }
        .sheet(item: $importBatch) { batch in
            NavigationStack { LineCheckImportPreview(rows: batch.rows) { commitImport($0) } }
        }
        .sheet(item: $editing) { r in NavigationStack { LineCheckEditor(record: r, rule: rule) } }
        .sheet(isPresented: $showNew) { NavigationStack { LineCheckEditor(record: nil, rule: rule) } }
        .alert("Import", isPresented: Binding(get: { importError != nil }, set: { if !$0 { importError = nil } })) {
            Button("OK") { importError = nil }
        } message: { Text(importError ?? "") }
    }

    private var summarySection: some View {
        let summary = Dictionary(grouping: records, by: \.status).mapValues(\.count)
        return Section {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: sizeClass == .regular ? 150 : 104), spacing: DS.Spacing.s)], spacing: DS.Spacing.s) {
                ForEach(LineCheckStatus.allCases, id: \.self) { s in
                    Button { filter = Self.filter(for: s) } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Label(s.label, systemImage: s.style.icon).font(.caption2.weight(.semibold)).foregroundStyle(s.style.color).lineLimit(1)
                            Text("\(summary[s] ?? 0)").font(DS.Typography.metric).foregroundStyle(DS.Palette.textPrimary).monospacedDigit()
                        }
                        .card(padding: DS.Spacing.s, glow: s.style.color)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(s.label) : \(summary[s] ?? 0)")
                }
            }
        }
        .listRowBackground(Color.clear)
    }

    static func filter(for status: LineCheckStatus) -> Filter {
        switch status {
        case .done: return .done
        case .scheduled: return .scheduled
        case .toReschedule: return .toReschedule
        case .notReceived: return .notReceived
        case .toVerify: return .toVerify
        case .toSchedule: return .toSchedule
        }
    }

    private var ruleSection: some View {
        Section {
            if rule.validatedByUser {
                Label("Échéances calculées : \(rule.validityMonths) mois calendaires après la fin du mois du contrôle ; renouvellement dans les \(rule.renewalWindowMonths) derniers mois. Source : \(rule.source).", systemImage: "checkmark.shield")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                Button("Retirer la validation") { rule.validatedByUser = false; LineCheckRuleStore.save(rule) }.font(.caption)
            } else {
                VStack(alignment: .leading, spacing: DS.Spacing.s) {
                    Label("Échéances non calculées", systemImage: "exclamationmark.shield").font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.waiting)
                    Text("Règle proposée d'après \(rule.source) : validité de \(rule.validityMonths) mois calendaires à compter de la fin du mois du contrôle ; contrôle refait dans les \(rule.renewalWindowMonths) derniers mois → nouvelle validité à compter de l'ancienne échéance. Vérifiez-la sur le document officiel avant de l'activer.")
                        .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                    Button("J'ai vérifié cette règle — calculer les échéances") { rule.validatedByUser = true; LineCheckRuleStore.save(rule) }
                        .buttonStyle(.bordered).font(.caption)
                }
            }
        }
    }

    private func markDone(_ r: LineCheckRecord) {
        r.lastCheck = r.plannedDate ?? Date()
        r.status = .done
        save(r, "effectué")
    }

    private func save(_ r: LineCheckRecord, _ action: String) {
        r.updatedAt = Date()
        ActivityLogger.log(context, entityID: r.id, type: "lineCheck", action: "Line Check \(action)", to: r.name)
        try? context.save()
    }

    /// Création ou mise à jour par matricule, sinon par nom exact + population (jamais de rapprochement approximatif).
    private func commitImport(_ rows: [LineCheckRow]) {
        var created = 0, updated = 0
        for row in rows {
            let existing = records.first { r in
                if let m = row.employeeNumber, let rm = r.employeeNumber { return m == rm }
                return TextNormalizer.fold(r.name) == TextNormalizer.fold(row.name) && r.populationRaw == row.population.rawValue
            }
            let r = existing ?? LineCheckRecord(name: row.name)
            if existing == nil { context.insert(r); created += 1 } else { updated += 1 }
            r.name = row.name
            r.employeeNumber = row.employeeNumber
            r.base = row.base
            r.populationRaw = row.population.rawValue
            r.lastCheck = row.lastCheck?.date(timeZone: tz)
            r.lastCheckUncertain = row.lastCheckUncertain
            r.plannedDate = row.plannedDate?.date(timeZone: tz)
            r.plannedUncertain = row.plannedUncertain
            r.status = row.status
            r.observation = row.observation
            r.importWarnings = row.importWarnings
            r.updatedAt = Date()
        }
        ActivityLogger.log(context, entityID: UUID(), type: "lineCheck", action: "import CSV", to: "\(created) créé(s), \(updated) mis à jour")
        try? context.save()
        importBatch = nil
    }

    private func exportCSV() -> String {
        let df = DateFormatter(); df.dateFormat = "dd.MM.yy"
        var out = "N°;Matricule;Nom et prénom;Base;Dernier LC;Date LC / prévue;Statut;Observation;Population\n"
        for (i, r) in records.enumerated() {
            let code: String
            switch r.status {
            case .done: code = "OK"
            case .toReschedule: code = "PP"
            case .notReceived: code = "LC pas"
            case .toVerify: code = "À vérifier"
            case .toSchedule: code = "À programmer"
            case .scheduled: code = ""
            }
            out += "\(i + 1);\(r.employeeNumber ?? "");\(r.name);\(r.base ?? "");\(r.lastCheck.map(df.string) ?? "");\(r.plannedDate.map(df.string) ?? "");\(code);\(r.observation.replacingOccurrences(of: ";", with: ","));\(r.populationRaw)\n"
        }
        return out
    }
}

struct ImportBatch: Identifiable {
    let id = UUID()
    let rows: [LineCheckRow]
}

/// Ligne du tableau.
struct LineCheckRow_: View {
    let record: LineCheckRecord
    let expiry: DayDate?
    let today: DayDate

    var body: some View {
        HStack(alignment: .top, spacing: DS.Spacing.m) {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(record.name).font(.subheadline.weight(.semibold)).foregroundStyle(DS.Palette.textPrimary)
                    Text(record.populationRaw).font(.caption2.weight(.bold)).padding(.horizontal, 5).padding(.vertical, 1)
                        .background(DS.Palette.backgroundSecondary, in: Capsule()).foregroundStyle(DS.Palette.textSecondary)
                    if record.isDemo { DemoBadge() }
                }
                HStack(spacing: DS.Spacing.m) {
                    if let last = record.lastCheck {
                        Label("Dernier : \(last.shortFrench)\(record.lastCheckUncertain ? " ?" : "")", systemImage: "clock.arrow.circlepath")
                    }
                    if let p = record.plannedDate {
                        Label("Prévu : \(p.shortFrench)\(record.plannedUncertain ? " ?" : "")", systemImage: "calendar")
                    }
                    if let e = expiry {
                        let days = today.days(until: e)
                        Label("Échéance \(e.frenchShort)", systemImage: days < 0 ? "exclamationmark.triangle" : "hourglass")
                            .foregroundStyle(days < 0 ? DS.Palette.urgent : days <= 60 ? DS.Palette.soon : DS.Palette.textSecondary)
                    }
                    if let b = record.base { Text(b) }
                }
                .font(.caption)
                .foregroundStyle(DS.Palette.textSecondary)
                if !record.observation.isEmpty {
                    Text(record.observation).font(.caption).foregroundStyle(DS.Palette.textSecondary).lineLimit(2)
                }
                if !record.importWarnings.isEmpty {
                    Label("\(record.importWarnings.count) point(s) à vérifier sur l'original", systemImage: "exclamationmark.bubble")
                        .font(.caption2).foregroundStyle(DS.Palette.soon)
                }
            }
            Spacer(minLength: 0)
            StatusBadge(style: record.status.style)
        }
        .contentShape(Rectangle())
        .pointerHover()
        .accessibilityElement(children: .combine)
    }
}

/// Relecture de l'import avant toute écriture.
struct LineCheckImportPreview: View {
    let rows: [LineCheckRow]
    let onConfirm: ([LineCheckRow]) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var excluded = Set<String>()

    var body: some View {
        List {
            Section {
                let summary = LineCheckSummary(rows: rows)
                ForEach(LineCheckStatus.allCases, id: \.self) { s in
                    LabeledContent { Text("\(summary.count(s))").monospacedDigit() } label: { Label(s.label, systemImage: s.style.icon).foregroundStyle(s.style.color) }
                }
            } footer: {
                Text("Mise à jour par matricule, sinon par nom exact. Les dates incertaines (« ? ») et les incohérences sont signalées : vérifiez-les sur l'original.")
            }
            Section("\(rows.count - excluded.count) ligne(s) retenue(s)") {
                ForEach(rows) { row in
                    Toggle(isOn: Binding(get: { !excluded.contains(row.id) }, set: { if $0 { excluded.remove(row.id) } else { excluded.insert(row.id) } })) {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack {
                                Text(row.name).font(.subheadline.weight(.medium))
                                Text(row.population.rawValue).font(.caption2).foregroundStyle(DS.Palette.textSecondary)
                                Spacer()
                                StatusBadge(style: row.status.style, compact: true)
                            }
                            Text([row.lastCheck.map { "Dernier \($0.frenchShort)" }, row.plannedDate.map { "Prévu \($0.frenchShort)" }].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption).foregroundStyle(DS.Palette.textSecondary)
                            ForEach(row.importWarnings, id: \.self) { w in
                                Label(w, systemImage: "exclamationmark.triangle").font(.caption2).foregroundStyle(DS.Palette.soon)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Relecture de l'import")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Importer (\(rows.count - excluded.count))") {
                    onConfirm(rows.filter { !excluded.contains($0.id) })
                    dismiss()
                }
                .disabled(rows.count == excluded.count)
            }
        }
    }
}

struct LineCheckEditor: View {
    let record: LineCheckRecord?
    let rule: LineCheckRule
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var employeeNumber = ""
    @State private var base = "ALG"
    @State private var population = "CDB"
    @State private var hasLast = false
    @State private var last = Date()
    @State private var hasPlanned = false
    @State private var planned = Date()
    @State private var status: LineCheckStatus = .toSchedule
    @State private var observation = ""
    @State private var checker = ""
    @State private var documentReceived = false

    var body: some View {
        Form {
            Section {
                TextField("Nom et prénom", text: $name)
                TextField("Matricule (facultatif)", text: $employeeNumber)
                Picker("Population", selection: $population) { Text("CDB").tag("CDB"); Text("FO").tag("FO") }
                TextField("Base", text: $base)
            }
            Section("Contrôle") {
                Picker("Statut", selection: $status) {
                    ForEach(LineCheckStatus.allCases, id: \.self) { Label($0.label, systemImage: $0.style.icon).tag($0) }
                }
                Toggle("Dernier contrôle connu", isOn: $hasLast)
                if hasLast { DatePicker("Dernier LC", selection: $last, displayedComponents: .date) }
                Toggle("Date programmée", isOn: $hasPlanned)
                if hasPlanned { DatePicker("Date prévue", selection: $planned, displayedComponents: .date) }
                TextField("Contrôleur / instructeur", text: $checker)
                Toggle("Document reçu", isOn: $documentReceived)
                TextField("Observation", text: $observation, axis: .vertical)
            }
            if hasLast, rule.validatedByUser {
                Section {
                    LabeledContent("Échéance calculée", value: rule.expiry(afterCheckOn: DayDate(date: last, timeZone: .current)).frenchShort)
                } footer: { Text("Selon la règle que vous avez validée (\(rule.source)).") }
            }
            if let record, !record.importWarnings.isEmpty {
                Section("Points signalés à l'import") {
                    ForEach(record.importWarnings, id: \.self) { Text($0).font(.caption) }
                    Button("Marquer comme vérifiés") { record.importWarnings = []; try? context.save() }
                }
            }
            if let record {
                Section { Button("Supprimer", role: .destructive) { context.delete(record); try? context.save(); dismiss() } }
            }
        }
        .navigationTitle(record == nil ? "Nouveau Line Check" : name)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer", action: save).disabled(name.isEmpty) }
        }
        .onAppear {
            guard let r = record else { return }
            name = r.name; employeeNumber = r.employeeNumber ?? ""; base = r.base ?? ""; population = r.populationRaw
            hasLast = r.lastCheck != nil; last = r.lastCheck ?? Date()
            hasPlanned = r.plannedDate != nil; planned = r.plannedDate ?? Date()
            status = r.status; observation = r.observation; checker = r.checker; documentReceived = r.documentReceived
        }
    }

    private func save() {
        let r = record ?? LineCheckRecord(name: name)
        if record == nil { context.insert(r) }
        if let old = record, old.status != status {
            ActivityLogger.log(context, entityID: r.id, type: "lineCheck", action: "statut", from: old.status.label, to: status.label)
        }
        r.name = name; r.employeeNumber = employeeNumber.isEmpty ? nil : employeeNumber
        r.base = base.isEmpty ? nil : base; r.populationRaw = population
        r.lastCheck = hasLast ? last : nil; r.plannedDate = hasPlanned ? planned : nil
        if hasLast { r.lastCheckUncertain = false }
        if hasPlanned { r.plannedUncertain = false }
        r.status = status; r.observation = observation; r.checker = checker; r.documentReceived = documentReceived
        r.updatedAt = Date()
        try? context.save()
        dismiss()
    }
}
