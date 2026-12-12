import SwiftUI
import SwiftData
import SectorOneCore

/// Agenda personnel (§15). Ne constitue pas une programmation officielle.
/// Aucune écriture dans un calendrier externe en Phase 1.
struct AgendaView: View {
    enum Mode: String, CaseIterable { case day = "Jour", week = "Semaine", month = "Mois", list = "Liste" }

    @Query(sort: \AgendaEvent.startDate) private var events: [AgendaEvent]
    @Query(sort: \TaskItem.dueDate) private var tasks: [TaskItem]
    @State private var mode: Mode = .month
    @State private var selectedDay = Calendar.current.startOfDay(for: Date())
    @State private var showNew = false
    @State private var editing: AgendaEvent?

    private let cal = Calendar.current

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Spacing.l) {
                Picker("Vue", selection: $mode) { ForEach(Mode.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                    .pickerStyle(.segmented)
                switch mode {
                case .month: MonthGrid(selectedDay: $selectedDay, events: events); dayAgenda(selectedDay)
                case .week: weekView
                case .day: dayHeader; dayAgenda(selectedDay)
                case .list: listView
                }
                Text("Agenda personnel : il ne remplace pas la programmation officielle de la compagnie.")
                    .font(.caption).foregroundStyle(DS.Palette.textSecondary)
            }
            .padding(DS.Spacing.l)
            .frame(maxWidth: 900)
            .frame(maxWidth: .infinity)
        }
        .screenBackground()
        .navigationTitle("Agenda")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNew = true } label: { Image(systemName: "plus") }.accessibilityLabel("Nouvel événement")
            }
            ToolbarItem(placement: .secondaryAction) {
                Button("Aujourd'hui") { selectedDay = cal.startOfDay(for: Date()) }
            }
        }
        .sheet(isPresented: $showNew) { NavigationStack { EventEditorView(event: nil, defaultDate: selectedDay) } }
        .sheet(item: $editing) { e in NavigationStack { EventEditorView(event: e, defaultDate: e.startDate) } }
    }

    private func events(on day: Date) -> [AgendaEvent] {
        events.filter { cal.isDate($0.startDate, inSameDayAs: day) }
    }

    private func tasks(on day: Date) -> [TaskItem] {
        tasks.filter { $0.status.isOpen && !$0.isArchived && ($0.dueDate.map { cal.isDate($0, inSameDayAs: day) } ?? false) }
    }

    private var dayHeader: some View {
        HStack {
            Button { selectedDay = cal.date(byAdding: .day, value: -1, to: selectedDay)! } label: { Image(systemName: "chevron.left") }
            Spacer()
            Text(selectedDay.longFrench.capitalized).font(.headline)
            Spacer()
            Button { selectedDay = cal.date(byAdding: .day, value: 1, to: selectedDay)! } label: { Image(systemName: "chevron.right") }
        }
    }

    @ViewBuilder
    private func dayAgenda(_ day: Date) -> some View {
        let dayEvents = events(on: day)
        let dayTasks = tasks(on: day)
        let conflicts = EventConflicts.conflictingIDs(dayEvents)
        VStack(alignment: .leading, spacing: DS.Spacing.s) {
            SectionHeader(day.longFrench.capitalized, icon: "calendar")
            if dayEvents.isEmpty && dayTasks.isEmpty {
                Text("Aucun événement ni échéance.").font(.subheadline).foregroundStyle(DS.Palette.textSecondary)
            }
            ForEach(dayEvents) { e in
                Button { editing = e } label: { EventRow(event: e, conflict: conflicts.contains(e.id)) }.buttonStyle(.plain)
            }
            ForEach(dayTasks) { t in TaskRow(task: t) }
        }
        .card()
    }

    private var weekView: some View {
        let start = cal.dateInterval(of: .weekOfYear, for: selectedDay)?.start ?? selectedDay
        return VStack(alignment: .leading, spacing: DS.Spacing.m) {
            HStack {
                Button { selectedDay = cal.date(byAdding: .weekOfYear, value: -1, to: selectedDay)! } label: { Image(systemName: "chevron.left") }
                Spacer()
                Text("Semaine du \(start.shortFrench)").font(.headline)
                Spacer()
                Button { selectedDay = cal.date(byAdding: .weekOfYear, value: 1, to: selectedDay)! } label: { Image(systemName: "chevron.right") }
            }
            ForEach(0..<7, id: \.self) { offset in
                let day = cal.date(byAdding: .day, value: offset, to: start)!
                let dayEvents = events(on: day)
                let dayTasks = tasks(on: day)
                VStack(alignment: .leading, spacing: 4) {
                    Text(day.formatted(.dateTime.weekday(.wide).day().month().locale(Locale(identifier: "fr_FR"))).capitalized)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(cal.isDateInToday(day) ? DS.Palette.accent : DS.Palette.textPrimary)
                    if dayEvents.isEmpty && dayTasks.isEmpty {
                        Text("—").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                    }
                    ForEach(dayEvents) { e in Button { editing = e } label: { EventRow(event: e, conflict: false) }.buttonStyle(.plain) }
                    ForEach(dayTasks) { t in Label(t.title, systemImage: "checklist").font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                }
                .card(padding: DS.Spacing.m)
            }
        }
    }

    private var listView: some View {
        let upcoming = events.filter { $0.startDate >= cal.startOfDay(for: Date()) }
        return VStack(alignment: .leading, spacing: DS.Spacing.s) {
            if upcoming.isEmpty {
                EmptyStateView(icon: "calendar", title: "Aucun événement à venir", message: "Les séances, cours et échéances validés apparaissent ici.")
            }
            ForEach(upcoming) { e in
                Button { editing = e } label: { EventRow(event: e, conflict: false, showDate: true) }.buttonStyle(.plain)
                Divider()
            }
        }
        .card()
    }
}

enum EventConflicts {
    /// Conflits horaires connus : événements non annulés, avec heure, qui se chevauchent.
    static func conflictingIDs(_ events: [AgendaEvent]) -> Set<UUID> {
        let timed = events.filter { !$0.isAllDay && !$0.isCancelled }
        var ids = Set<UUID>()
        for (i, a) in timed.enumerated() {
            for b in timed.dropFirst(i + 1) {
                let aEnd = a.endDate ?? a.startDate.addingTimeInterval(3600)
                let bEnd = b.endDate ?? b.startDate.addingTimeInterval(3600)
                if a.startDate < bEnd && b.startDate < aEnd { ids.insert(a.id); ids.insert(b.id) }
            }
        }
        return ids
    }
}

struct EventRow: View {
    let event: AgendaEvent
    var conflict: Bool
    var showDate = false

    var body: some View {
        HStack(spacing: DS.Spacing.m) {
            RoundedRectangle(cornerRadius: 2).fill(event.category?.color ?? DS.Palette.scheduled).frame(width: 4, height: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(event.title).font(.subheadline.weight(.medium)).strikethrough(event.isCancelled)
                    .foregroundStyle(event.isCancelled ? DS.Palette.textSecondary : DS.Palette.textPrimary)
                HStack(spacing: DS.Spacing.s) {
                    Text(showDate ? (event.isAllDay ? event.startDate.longFrench : event.startDate.dayTimeFrench)
                                  : (event.isAllDay ? "Journée" : event.startDate.formatted(date: .omitted, time: .shortened)))
                    Text("· \(event.kind.label)")
                    if event.isCancelled { Label("Annulé", systemImage: "xmark.circle") }
                    if conflict { Label("Conflit horaire", systemImage: "exclamationmark.triangle").foregroundStyle(DS.Palette.soon) }
                }
                .font(.caption)
                .foregroundStyle(DS.Palette.textSecondary)
            }
            Spacer()
            if event.isDemo { DemoBadge() }
        }
        .contentShape(Rectangle())
        .pointerHover()
    }
}

struct MonthGrid: View {
    @Binding var selectedDay: Date
    let events: [AgendaEvent]
    @State private var month = Date()
    private let cal = Calendar.current

    var body: some View {
        let interval = cal.dateInterval(of: .month, for: month)!
        let firstWeekday = (cal.component(.weekday, from: interval.start) + 5) % 7 // lundi = 0
        let days = cal.range(of: .day, in: .month, for: month)!.count
        VStack(spacing: DS.Spacing.s) {
            HStack {
                Button { month = cal.date(byAdding: .month, value: -1, to: month)! } label: { Image(systemName: "chevron.left") }
                    .accessibilityLabel("Mois précédent")
                Spacer()
                Text(month.formatted(.dateTime.month(.wide).year().locale(Locale(identifier: "fr_FR"))).capitalized).font(.headline)
                Spacer()
                Button { month = cal.date(byAdding: .month, value: 1, to: month)! } label: { Image(systemName: "chevron.right") }
                    .accessibilityLabel("Mois suivant")
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 7), spacing: 6) {
                ForEach(["L", "M", "M", "J", "V", "S", "D"].indices, id: \.self) { i in
                    Text(["L", "M", "M", "J", "V", "S", "D"][i]).font(.caption2.weight(.semibold)).foregroundStyle(DS.Palette.textSecondary)
                }
                ForEach(0..<firstWeekday, id: \.self) { _ in Color.clear.frame(height: 40) }
                ForEach(1...days, id: \.self) { dayNumber in
                    let date = cal.date(byAdding: .day, value: dayNumber - 1, to: interval.start)!
                    let dayEvents = events.filter { cal.isDate($0.startDate, inSameDayAs: date) && !$0.isCancelled }
                    let selected = cal.isDate(date, inSameDayAs: selectedDay)
                    Button { selectedDay = date } label: {
                        VStack(spacing: 3) {
                            Text("\(dayNumber)")
                                .font(.subheadline.weight(cal.isDateInToday(date) ? .bold : .regular))
                                .foregroundStyle(selected ? .white : (cal.isDateInToday(date) ? DS.Palette.accent : DS.Palette.textPrimary))
                            HStack(spacing: 2) {
                                ForEach(dayEvents.prefix(3)) { e in
                                    Circle().fill(selected ? .white : (e.category?.color ?? DS.Palette.scheduled)).frame(width: 5, height: 5)
                                }
                            }
                            .frame(height: 5)
                        }
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background(selected ? DS.Palette.accent : Color.clear, in: RoundedRectangle(cornerRadius: DS.Radius.s))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(date.longFrench), \(dayEvents.count) événement(s)")
                }
            }
        }
        .card()
        .onAppear { month = selectedDay }
    }
}

struct EventEditorView: View {
    let event: AgendaEvent?
    let defaultDate: Date
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil && $0.isActive }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]
    @Query(sort: \TrainingCase.updatedAt, order: .reverse) private var cases: [TrainingCase]
    @Query(sort: \AgendaEvent.startDate) private var allEvents: [AgendaEvent]

    @State private var title = ""
    @State private var kind: EventKind = .other
    @State private var start = Date()
    @State private var end = Date().addingTimeInterval(3600)
    @State private var allDay = false
    @State private var location = ""
    @State private var notes = ""
    @State private var categoryCode = ""
    @State private var caseID: UUID?
    @State private var loaded = false
    @State private var confirmCancel = false

    private var conflicts: [AgendaEvent] {
        guard !allDay else { return [] }
        return allEvents.filter { e in
            e.id != event?.id && !e.isAllDay && !e.isCancelled &&
            e.startDate < end && start < (e.endDate ?? e.startDate.addingTimeInterval(3600))
        }
    }

    var body: some View {
        Form {
            Section {
                TextField("Titre", text: $title)
                Picker("Type", selection: $kind) { ForEach(EventKind.allCases, id: \.self) { Text($0.label).tag($0) } }
                Picker("Catégorie", selection: $categoryCode) {
                    Text("Aucune").tag("")
                    ForEach(categories) { Text($0.name).tag($0.code) }
                }
                Picker("Dossier", selection: $caseID) {
                    Text("Aucun").tag(UUID?.none)
                    ForEach(cases.filter { $0.status.isOpen || $0.id == caseID }) { Text($0.title).tag(UUID?.some($0.id)) }
                }
            }
            Section {
                Toggle("Toute la journée", isOn: $allDay)
                DatePicker("Début", selection: $start, displayedComponents: allDay ? [.date] : [.date, .hourAndMinute])
                if !allDay { DatePicker("Fin", selection: $end, in: start..., displayedComponents: [.date, .hourAndMinute]) }
                if !conflicts.isEmpty {
                    Label("Conflit avec : \(conflicts.map(\.title).joined(separator: ", "))", systemImage: "exclamationmark.triangle")
                        .foregroundStyle(DS.Palette.soon).font(.footnote)
                }
            }
            Section {
                TextField("Lieu", text: $location)
                TextField("Notes", text: $notes, axis: .vertical).lineLimit(2...6)
            }
            if let event {
                Section {
                    if event.isCancelled {
                        Button("Rétablir l'événement") { event.statusRaw = "SCHEDULED"; try? context.save(); dismiss() }
                    } else {
                        Button("Annuler l'événement", role: .destructive) { confirmCancel = true }
                    }
                    Button("Supprimer", role: .destructive) { context.delete(event); try? context.save(); dismiss() }
                }
            }
        }
        .navigationTitle(event == nil ? "Nouvel événement" : "Événement")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Fermer") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) { Button("Enregistrer", action: save).disabled(title.isEmpty) }
        }
        .confirmationDialog("Annuler cet événement ?", isPresented: $confirmCancel) {
            Button("Annuler l'événement", role: .destructive) {
                event?.statusRaw = "CANCELLED"
                if let id = event?.id { ActivityLogger.log(context, entityID: id, type: "event", action: "annulation") }
                try? context.save()
                dismiss()
            }
        } message: { Text("L'événement reste visible, barré. Les rappels du dossier lié se gèrent depuis le dossier.") }
        .onAppear(perform: load)
    }

    private func load() {
        guard !loaded else { return }
        loaded = true
        if let e = event {
            title = e.title; kind = e.kind; start = e.startDate; end = e.endDate ?? e.startDate.addingTimeInterval(3600)
            allDay = e.isAllDay; location = e.location; notes = e.notes; categoryCode = e.category?.code ?? ""; caseID = e.trainingCase?.id
        } else {
            start = Calendar.current.date(bySettingHour: 9, minute: 0, second: 0, of: defaultDate) ?? defaultDate
            end = start.addingTimeInterval(3600)
        }
    }

    private func save() {
        let e = event ?? AgendaEvent(title: title, kind: kind, startDate: start, isAllDay: allDay)
        if event == nil { context.insert(e) }
        e.title = title; e.kindRaw = kind.rawValue; e.startDate = start; e.endDate = allDay ? nil : end
        e.isAllDay = allDay; e.location = location; e.notes = notes
        e.category = categories.first { $0.code == categoryCode }
        e.trainingCase = caseID.flatMap { id in cases.first { $0.id == id } }
        try? context.save()
        dismiss()
    }
}
