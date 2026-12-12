import SwiftUI
import SwiftData
import Speech

struct SettingsView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(\.modelContext) private var context
    @Query private var profiles: [UserProfile]
    @State private var showConsent = false
    @State private var apiKeyDraft = ""
    @State private var hasKey = KeychainStore.get(KeychainStore.claudeAPIKeyAccount) != nil
    @State private var appleAvailability = "Vérification…"

    var body: some View {
        @Bindable var settings = settings
        Form {
            if let profile = profiles.first {
                Section("Profil") {
                    NavigationLink { ProfileEditorView(profile: profile) } label: {
                        VStack(alignment: .leading) {
                            Text(profile.fullName).font(.headline)
                            Text("\(profile.jobTitle) · \(profile.aircraftSector)").font(.caption).foregroundStyle(DS.Palette.textSecondary)
                        }
                    }
                }
            }

            Section {
                Picker("Moteur d'analyse", selection: Binding(
                    get: { settings.engine },
                    set: { newValue in
                        if newValue == .claude && !settings.externalAIConsent { showConsent = true } else { settings.engine = newValue }
                    })) {
                    ForEach(AnalysisEngineChoice.allCases) { Text($0.label).tag($0) }
                }
                Toggle("Analyser automatiquement après l'enregistrement", isOn: $settings.autoAnalyzeAfterRecording)
                if settings.engine == .appleOnDevice {
                    LabeledContent("Disponibilité", value: appleAvailability)
                }
                if settings.engine == .claude {
                    LabeledContent("Consentement envoi externe", value: settings.externalAIConsent ? "Donné" : "Non donné")
                    Toggle("Pseudonymiser noms et matricules", isOn: $settings.anonymizeExternal)
                    TextField("Modèle", text: $settings.claudeModel).textInputAutocapitalization(.never).autocorrectionDisabled()
                    if hasKey {
                        LabeledContent("Clé API", value: "Enregistrée dans le Trousseau")
                        Button("Supprimer la clé", role: .destructive) { KeychainStore.delete(KeychainStore.claudeAPIKeyAccount); hasKey = false }
                    } else {
                        SecureField("Clé API Anthropic", text: $apiKeyDraft)
                        Button("Enregistrer la clé dans le Trousseau") {
                            try? KeychainStore.set(apiKeyDraft.trimmingCharacters(in: .whitespacesAndNewlines), for: KeychainStore.claudeAPIKeyAccount)
                            apiKeyDraft = ""
                            hasKey = KeychainStore.get(KeychainStore.claudeAPIKeyAccount) != nil
                        }.disabled(apiKeyDraft.isEmpty)
                    }
                    Button("Retirer le consentement", role: .destructive) {
                        settings.externalAIConsent = false
                        settings.engine = .rules
                    }
                }
            } header: {
                Text("Intelligence artificielle")
            } footer: {
                Text(engineFooter)
            }

            Section {
                Toggle("Reconnaissance vocale Apple en ligne", isOn: $settings.allowServerSpeechRecognition)
                LabeledContent("Reconnaissance sur l'appareil (français)", value: TranscriptionService.onDeviceSupported ? "Disponible" : "Indisponible")
                NavigationLink("Dictionnaire métier") { DictionaryView() }
            } header: {
                Text("Transcription")
            } footer: {
                Text("Désactivée par défaut : l'audio ne quitte pas l'appareil. Si la reconnaissance sur l'appareil n'est pas disponible, les mémos restent en attente et le texte peut être saisi manuellement.")
            }

            if let profile = profiles.first {
                Section("Rappels") {
                    Stepper("Heure par défaut : \(String(format: "%02d:%02d", profile.defaultReminderHour, profile.defaultReminderMinute))",
                            value: Binding(get: { profile.defaultReminderHour }, set: { profile.defaultReminderHour = $0; try? context.save() }), in: 0...23)
                    Stepper("Morning Briefing : \(String(format: "%02d:%02d", profile.briefingHour, profile.briefingMinute))",
                            value: Binding(get: { profile.briefingHour }, set: { profile.briefingHour = $0; try? context.save()
                                Task { await NotificationService.shared.resync() } }), in: 4...12)
                    NavigationLink("Centre des rappels") { RemindersView() }
                }
                Section("Programme") {
                    Stepper("Vols d'évaluation requis : \(profile.evaluationFlightsTotal)",
                            value: Binding(get: { profile.evaluationFlightsTotal }, set: { profile.evaluationFlightsTotal = $0; try? context.save() }), in: 1...20)
                    NavigationLink("Catégories") { CategoriesManagerView() }
                }
            }

            Section {
                Toggle("Verrouillage \(AppLock.shared.biometryLabel)", isOn: $settings.biometricLockEnabled)
                Picker("Verrouillage automatique", selection: $settings.autoLockDelay) {
                    Text("Immédiat").tag(0); Text("1 minute").tag(60); Text("5 minutes").tag(300); Text("15 minutes").tag(900)
                }
                .disabled(!settings.biometricLockEnabled)
            } header: { Text("Sécurité") }

            Section("Apparence") {
                NavigationLink {
                    AppearanceStudioView()
                } label: {
                    Label("Studio d'apparence", systemImage: "paintpalette")
                }
                Toggle("Retours haptiques", isOn: $settings.hapticsEnabled)
            }

            Section {
                NavigationLink("Sauvegarde et restauration") { BackupView() }
                NavigationLink("Données de démonstration") { DemoDataView() }
                NavigationLink("Archives (dossiers clos)") { CasesListView(filter: .closed) }
            } header: { Text("Données") } footer: {
                Text("Stockage local uniquement. Synchronisation iCloud : non activée (prévue en option, avec consentement explicite).")
            }

            Section("À propos") {
                LabeledContent("Version", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "—")
                Text("Outil personnel d'organisation. Il ne remplace pas les systèmes officiels de programmation, de qualification, de contrôle ou de conformité réglementaire de la compagnie.")
                    .font(.footnote).foregroundStyle(DS.Palette.textSecondary)
            }
        }
        .navigationTitle("Paramètres")
        .sheet(isPresented: $showConsent) { ExternalAIConsentView() }
        .task { appleAvailability = await appleStatus() }
    }

    private var engineFooter: String {
        switch settings.engine {
        case .rules: return "Analyse locale déterministe par règles : hors connexion, aucune transmission. Elle n'est pas une IA ; ses propositions sont toujours à valider."
        case .appleOnDevice: return "Modèle Apple exécuté sur l'appareil (iOS 26+, Apple Intelligence activé). Aucune transmission externe. En cas d'indisponibilité, l'analyse locale par règles est utilisée et signalée."
        case .claude: return "Les transcriptions sont envoyées à l'API d'Anthropic (coût à l'usage sur votre compte API). Les noms et matricules sont pseudonymisés si l'option est active. Jamais de documents internes complets. Hors connexion, les mémos sont mis en file d'attente."
        }
    }

    private func appleStatus() async -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            switch await AppleFoundationModelsEngine().availability() {
            case .available: return "Disponible"
            case .unavailable(let r): return "Indisponible (\(r))"
            }
        }
        #endif
        return "Nécessite iOS 26 et Apple Intelligence"
    }
}

/// Consentement explicite avant toute transmission vers un service IA externe (§34).
struct ExternalAIConsentView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DS.Spacing.l) {
                    Image(systemName: "lock.shield").font(.system(size: 44)).foregroundStyle(DS.Palette.accent)
                    Text("Envoi vers l'API Claude").font(.title2.bold())
                    VStack(alignment: .leading, spacing: DS.Spacing.m) {
                        Label("Ce qui est transmis : la transcription du mémo analysé, la liste de vos catégories, les titres de vos dossiers ouverts (pour proposer des mises à jour) et votre dictionnaire métier.", systemImage: "arrow.up.doc")
                        Label("Ce qui n'est jamais transmis : l'audio, les pièces jointes, les documents internes, votre clé API dans les journaux.", systemImage: "nosign")
                        Label("Pseudonymisation : les noms précédés d'un grade, les noms connus et les matricules sont remplacés par des jetons, restaurés sur l'appareil.", systemImage: "person.crop.circle.badge.questionmark")
                        Label("Coût : facturé à l'usage sur votre compte Anthropic.", systemImage: "eurosign.circle")
                        Label("Vous pouvez retirer ce consentement à tout moment dans Paramètres.", systemImage: "arrow.uturn.backward")
                    }
                    .font(.subheadline)
                    Button {
                        settings.externalAIConsent = true
                        settings.engine = .claude
                        dismiss()
                    } label: { Text("J'accepte l'envoi externe").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent)
                    Button("Refuser", role: .cancel) { dismiss() }.frame(maxWidth: .infinity)
                }
                .padding(DS.Spacing.xl)
            }
        }
    }
}

struct ProfileEditorView: View {
    @Bindable var profile: UserProfile
    @Environment(\.modelContext) private var context

    var body: some View {
        Form {
            Section("Identité") {
                TextField("Nom complet", text: $profile.fullName)
                TextField("Fonction", text: $profile.jobTitle)
                TextField("Secteur", text: $profile.aircraftSector)
                TextField("Appellation (briefing)", text: $profile.greetingName)
            }
            Section("Application") {
                TextField("Nom de l'application", text: $profile.appName)
                Picker("Fuseau horaire", selection: $profile.timezoneIdentifier) {
                    ForEach(["Africa/Algiers", "Europe/Paris", "UTC", "Africa/Tunis", "Africa/Casablanca", "Europe/London"], id: \.self) { Text($0).tag($0) }
                }
            }
        }
        .navigationTitle("Profil")
        .onDisappear { try? context.save() }
    }
}

struct CategoriesManagerView: View {
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil }, sort: \TrainingCategory.sortOrder) private var categories: [TrainingCategory]
    @Environment(\.modelContext) private var context
    @State private var newName = ""

    var body: some View {
        List {
            Section {
                ForEach(categories) { c in
                    NavigationLink { CategoryEditorView(category: c) } label: {
                        HStack {
                            Image(systemName: c.icon).foregroundStyle(c.color).frame(width: 28)
                            Text(c.name).foregroundStyle(c.isActive ? DS.Palette.textPrimary : DS.Palette.textSecondary)
                            Spacer()
                            if !c.isActive { Text("Désactivée").font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                        }
                    }
                }
                .onMove { from, to in
                    var ordered = categories
                    ordered.move(fromOffsets: from, toOffset: to)
                    for (i, c) in ordered.enumerated() { c.sortOrder = i }
                    try? context.save()
                }
            } footer: {
                Text("Glissez pour réordonner. Une catégorie désactivée est masquée mais ses dossiers sont conservés.")
            }
            Section("Nouvelle catégorie") {
                HStack {
                    TextField("Nom", text: $newName)
                    Button("Ajouter") {
                        let c = TrainingCategory(code: "CUSTOM_\(UUID().uuidString.prefix(8))", name: newName, colorHex: "#0EA5E9", icon: "folder", sortOrder: categories.count)
                        context.insert(c)
                        try? context.save()
                        newName = ""
                    }.disabled(newName.isEmpty)
                }
            }
        }
        .toolbar { EditButton() }
        .navigationTitle("Catégories")
    }
}

struct CategoryEditorView: View {
    @Bindable var category: TrainingCategory
    @Environment(\.modelContext) private var context
    @Query(filter: #Predicate<TrainingCategory> { $0.parent == nil }, sort: \TrainingCategory.sortOrder) private var roots: [TrainingCategory]
    @State private var newSub = ""
    @State private var mergeTarget: TrainingCategory?
    @State private var confirmMerge = false

    private let palette = ["#3B82F6", "#14B8A6", "#8B5CF6", "#F59E0B", "#6366F1", "#06B6D4", "#EC4899", "#F97316", "#EF4444", "#64748B", "#94A3B8", "#0EA5E9", "#22C55E"]
    private let icons = ["gauge.with.dots.needle.67percent", "airplane.departure", "person.badge.shield.checkmark", "checklist.checked", "checkmark.seal",
                         "graduationcap", "person.2.badge.gearshape", "rosette", "exclamationmark.shield", "doc.text", "building.2", "hammer", "info.circle", "folder", "star"]

    var body: some View {
        Form {
            Section {
                TextField("Nom", text: $category.name)
                Toggle("Active", isOn: $category.isActive)
            }
            Section("Couleur") {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 7)) {
                    ForEach(palette, id: \.self) { hex in
                        Circle().fill(Color(hex: hex)).frame(width: 30, height: 30)
                            .overlay(Circle().strokeBorder(.primary, lineWidth: category.colorHex == hex ? 3 : 0))
                            .onTapGesture { category.colorHex = hex }
                            .accessibilityLabel("Couleur \(hex)")
                    }
                }
            }
            Section("Icône") {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 6)) {
                    ForEach(icons, id: \.self) { icon in
                        Image(systemName: icon).frame(width: 36, height: 36)
                            .background(category.icon == icon ? category.color.opacity(0.2) : .clear, in: RoundedRectangle(cornerRadius: 8))
                            .onTapGesture { category.icon = icon }
                    }
                }
            }
            Section("Sous-catégories") {
                ForEach(category.subcategoryList) { sub in Text(sub.name) }
                    .onDelete { idx in
                        let list = category.subcategoryList
                        for i in idx { list[i].isActive = false }
                        try? context.save()
                    }
                HStack {
                    TextField("Nouvelle sous-catégorie", text: $newSub)
                    Button("Ajouter") {
                        let sub = TrainingCategory(code: "\(category.code).\(UUID().uuidString.prefix(6))", name: newSub, colorHex: category.colorHex,
                                                   icon: category.icon, sortOrder: category.subcategoryList.count)
                        sub.parent = category
                        context.insert(sub)
                        try? context.save()
                        newSub = ""
                    }.disabled(newSub.isEmpty)
                }
            }
            Section {
                Picker("Fusionner dans", selection: $mergeTarget) {
                    Text("—").tag(TrainingCategory?.none)
                    ForEach(roots.filter { $0.id != category.id }) { Text($0.name).tag(TrainingCategory?.some($0)) }
                }
                Button("Fusionner", role: .destructive) { confirmMerge = true }.disabled(mergeTarget == nil)
            } footer: {
                Text("Les dossiers, tâches, notes et événements sont déplacés vers la catégorie cible ; celle-ci est ensuite désactivée.")
            }
        }
        .navigationTitle(category.name)
        .confirmationDialog("Fusionner « \(category.name) » dans « \(mergeTarget?.name ?? "") » ?", isPresented: $confirmMerge, titleVisibility: .visible) {
            Button("Fusionner", role: .destructive) { merge() }
        }
        .onDisappear { try? context.save() }
    }

    private func merge() {
        guard let target = mergeTarget else { return }
        for c in category.cases ?? [] { c.category = target }
        for t in category.tasks ?? [] { t.category = target }
        for n in category.notes ?? [] { n.category = target }
        for e in category.events ?? [] { e.category = target }
        category.isActive = false
        ActivityLogger.log(context, entityID: category.id, type: "category", action: "fusion", to: target.name)
        try? context.save()
    }
}

struct DictionaryView: View {
    @Query(sort: \DictionaryTerm.term) private var terms: [DictionaryTerm]
    @Environment(\.modelContext) private var context
    @State private var newTerm = ""
    @State private var newVariants = ""
    @State private var kind = "term"

    var body: some View {
        List {
            Section {
                TextField("Terme (ex. nom d'un pilote, abréviation)", text: $newTerm)
                TextField("Variantes mal reconnues, séparées par ;", text: $newVariants)
                Picker("Type", selection: $kind) {
                    Text("Terme").tag("term"); Text("Personne").tag("person"); Text("Service").tag("service")
                    Text("Abréviation").tag("abbreviation"); Text("Expression").tag("expression")
                }
                Button("Ajouter") {
                    context.insert(DictionaryTerm(term: newTerm, variants: newVariants, kind: kind))
                    try? context.save()
                    newTerm = ""; newVariants = ""
                }.disabled(newTerm.isEmpty)
            } footer: {
                Text("Utilisé pour améliorer la reconnaissance vocale (vocabulaire contextuel), corriger la transcription et guider l'analyse.")
            }
            Section("Termes (\(terms.count))") {
                ForEach(terms) { t in
                    VStack(alignment: .leading) {
                        Text(t.term).font(.subheadline.weight(.medium))
                        if !t.variants.isEmpty { Text(t.variants).font(.caption).foregroundStyle(DS.Palette.textSecondary) }
                    }
                }
                .onDelete { idx in for i in idx { context.delete(terms[i]) }; try? context.save() }
            }
        }
        .navigationTitle("Dictionnaire métier")
    }
}

struct BackupView: View {
    @Environment(\.modelContext) private var context
    @State private var includeAudio = true
    @State private var document: BackupDocument?
    @State private var exporting = false
    @State private var importing = false
    @State private var pendingRestore: (BackupPayload, URL)?
    @State private var message: String?

    var body: some View {
        Form {
            Section {
                Toggle("Inclure les fichiers audio", isOn: $includeAudio)
                Button("Exporter une sauvegarde") {
                    do { document = try BackupService.makeDocument(context: context, includeAudio: includeAudio); exporting = true }
                    catch { message = error.localizedDescription }
                }
            } footer: {
                Text("Sauvegarde locale au format JSON lisible (+ audio). Conservez-la dans un emplacement sûr : elle contient des informations professionnelles.")
            }
            Section {
                Button("Restaurer depuis une sauvegarde…") { importing = true }
            } footer: {
                Text("La sauvegarde est vérifiée avant toute modification. La restauration ajoute les éléments manquants et ne supprime aucune donnée existante.")
            }
            if let payload = pendingRestore?.0 {
                Section("Contenu de la sauvegarde du \(payload.createdAt.dayTimeFrench)") {
                    LabeledContent("Dossiers", value: "\(payload.cases.count)")
                    LabeledContent("Tâches", value: "\(payload.tasks.count)")
                    LabeledContent("Notes", value: "\(payload.notes.count)")
                    LabeledContent("Mémos", value: "\(payload.memos.count)")
                    LabeledContent("Événements", value: "\(payload.events.count)")
                    Button("Confirmer la restauration") {
                        if let pending = pendingRestore {
                            let url = pending.1
                            let n = BackupService.restore(pending.0, from: url, context: context)
                            message = "\(n) élément(s) restauré(s)."
                            url.stopAccessingSecurityScopedResource()
                        }
                        pendingRestore = nil
                    }
                    Button("Annuler", role: .cancel) { pendingRestore?.1.stopAccessingSecurityScopedResource(); pendingRestore = nil }
                }
            }
            if let message { Section { Text(message) } }
        }
        .navigationTitle("Sauvegarde")
        .fileExporter(isPresented: $exporting, document: document, contentType: .sectorOneBackup,
                      defaultFilename: "SectorOne-\(Date().formatted(.iso8601.year().month().day()))") { result in
            if case .failure(let e) = result { message = e.localizedDescription } else { message = "Sauvegarde exportée." }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.sectorOneBackup, .folder]) { result in
            switch result {
            case .success(let url):
                _ = url.startAccessingSecurityScopedResource()
                do { pendingRestore = try BackupService.readBackup(at: url) }
                catch { message = error.localizedDescription; url.stopAccessingSecurityScopedResource() }
            case .failure(let e): message = e.localizedDescription
            }
        }
    }
}

struct OnboardingView: View {
    @Bindable var profile: UserProfile
    @Environment(\.modelContext) private var context
    @State private var step = 0

    var body: some View {
        VStack(spacing: DS.Spacing.xl) {
            Spacer()
            SectorOneLogo(size: 120)
            VStack(spacing: DS.Spacing.s) {
                Text(profile.appName).font(.largeTitle.weight(.heavy)).tracking(2)
                Text("Intelligent Training Management").font(.headline).foregroundStyle(DS.Palette.textSecondary)
                Text("Your Training. Under Control.").font(.subheadline).foregroundStyle(DS.Palette.cyan)
            }
            if step == 0 {
                VStack(alignment: .leading, spacing: DS.Spacing.m) {
                    Label("Je parle : un mémo, plusieurs sujets.", systemImage: "mic.fill")
                    Label("L'application comprend et organise.", systemImage: "square.grid.2x2")
                    Label("Elle me rappelle.", systemImage: "bell")
                    Label("Je garde le contrôle : rien n'est créé sans validation.", systemImage: "checkmark.shield")
                }
                .font(.body)
                .card()
                Button("Continuer") { step = 1 }.buttonStyle(.borderedProminent)
            } else {
                VStack(spacing: DS.Spacing.m) {
                    TextField("Nom complet", text: $profile.fullName).textFieldStyle(.roundedBorder)
                    TextField("Fonction", text: $profile.jobTitle).textFieldStyle(.roundedBorder)
                    TextField("Secteur", text: $profile.aircraftSector).textFieldStyle(.roundedBorder)
                    Text("Le micro n'est activé que lorsque vous touchez le bouton d'enregistrement. Aucun appel téléphonique n'est enregistré.")
                        .font(.footnote).foregroundStyle(DS.Palette.textSecondary).multilineTextAlignment(.center)
                }
                .padding(.horizontal)
                Button("Commencer") {
                    profile.hasCompletedOnboarding = true
                    try? context.save()
                    Task { _ = await NotificationService.shared.requestAuthorization() }
                }
                .buttonStyle(.borderedProminent)
            }
            Spacer()
        }
        .padding(DS.Spacing.xl)
        .frame(maxWidth: 560)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .screenBackground()
    }
}

struct LockView: View {
    @State private var lock = AppLock.shared

    var body: some View {
        VStack(spacing: DS.Spacing.l) {
            SectorOneLogo(size: 96)
            Image(systemName: "lock.fill").font(.title2).foregroundStyle(DS.Palette.textSecondary)
            Text("SECTOR ONE verrouillé").font(.title2.bold())
            Button("Déverrouiller avec \(lock.biometryLabel)") { Task { await lock.unlock() } }.buttonStyle(.borderedProminent)
            if let e = lock.lastError { Text(e).font(.footnote).foregroundStyle(DS.Palette.urgent) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(AppBackground().ignoresSafeArea())
        .task { await lock.unlock() }
    }
}
