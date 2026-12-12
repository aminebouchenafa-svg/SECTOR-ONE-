import Foundation

/// Analyse locale DÉTERMINISTE par règles (aucune IA).
///
/// Elle fonctionne hors connexion et sert :
///  - de moteur par défaut lorsqu'aucun moteur IA n'est disponible ou autorisé ;
///  - de filet de sécurité si le moteur IA échoue.
/// Elle est présentée comme « Analyse locale (règles) » dans l'interface :
/// elle ne prétend jamais être une intelligence artificielle.
public struct RuleBasedAnalyzer: Sendable {
    public var context: DateContext
    public var categories: [CategoryDefinition]
    public var evaluationFlightsTotal: Int
    public var knownPeople: [String]

    public init(context: DateContext, categories: [CategoryDefinition] = CategoryCatalog.all,
                evaluationFlightsTotal: Int = 5, knownPeople: [String] = []) {
        self.context = context
        self.categories = categories
        self.evaluationFlightsTotal = evaluationFlightsTotal
        self.knownPeople = knownPeople
    }

    // MARK: - Vocabulaire

    static let topicMarkers = ["ensuite", "concernant", "pour le ", "pour la ", "pour les ", "pour l'", "et pour", "par ailleurs",
                               "autre chose", "autre point", "deuxieme chose", "troisieme chose", "deuxieme point", "enfin",
                               "egalement", "au sujet", "s'agissant", "cote ", "dernier point", "premier point", "et puis",
                               "puis,", "aussi,", "autre sujet", "nouveau sujet", "et concernant", "quant a"]

    static let actionVerbs = ["verifier", "contacter", "appeler", "rappeler", "recuperer", "confirmer", "programmer", "reprogrammer",
                              "envoyer", "informer", "preparer", "relancer", "valider", "demander", "transmettre", "organiser",
                              "planifier", "rediger", "reviser", "mettre a jour", "prevenir", "annuler", "deplacer", "convoquer",
                              "signer", "imprimer", "voir", "regler", "traiter", "finaliser", "terminer", "reserver", "completer",
                              "corriger", "diffuser", "saisir", "joindre", "faire", "remplir", "obtenir", "recevoir", "prendre",
                              "reunir", "presenter", "analyser", "lire", "noter", "affecter", "designer", "trouver", "chercher"]

    static let taskTriggers = ["il faut ", "il faudra ", "il faudrait ", "je dois ", "on doit ", "je vais devoir ", "il va falloir ",
                               "penser a ", "ne pas oublier de ", "n'oublie pas de ", "a faire : ", "je dois encore ", "il reste a ",
                               "je voudrais ", "il est necessaire de ", "merci de "]

    static let reminderMarkers = ["rappelle-moi", "rappelle moi", "rappelez-moi", "relance-moi", "relance moi", "fais-moi penser",
                                  "fais moi penser", "pense a me rappeler", "mets un rappel", "mets-moi un rappel", "programme un rappel",
                                  "previens-moi", "previens moi"]

    static let ordinals: [String: Int] = ["premier": 1, "1er": 1, "deuxieme": 2, "second": 2, "2e": 2, "2eme": 2,
                                          "troisieme": 3, "3e": 3, "3eme": 3, "quatrieme": 4, "4e": 4, "4eme": 4,
                                          "cinquieme": 5, "5e": 5, "5eme": 5, "sixieme": 6, "6e": 6, "6eme": 6]

    // MARK: - Point d'entrée

    public func analyze(_ transcript: String) -> AnalysisResult {
        let clean = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else {
            return AnalysisResult(memoTitle: "Mémo vide", summary: "Aucun contenu à analyser.", items: [])
        }
        let foldedAll = TextNormalizer.fold(clean)
        let noReminder = ["pas de rappel", "ne cree pas de rappel", "sans rappel", "aucun rappel", "ne mets pas de rappel"]
            .contains { foldedAll.contains($0) }
        let noteOnly = ["note simplement", "simplement noter", "juste noter", "note juste", "pour information", "a titre d'information", "pour info"]
            .contains { foldedAll.contains($0) }

        let resolver = FrenchDateResolver(context: context)
        let informationDate = resolver.findAll(in: clean).first { $0.qualifier == .past }?.day

        let sentences = Self.splitSentences(clean)
        let segments = segment(sentences)

        var items: [AnalysisItem] = segments.compactMap { buildItem(from: $0, noReminder: noReminder, noteOnly: noteOnly) }

        if items.isEmpty {
            // Aucune structure détectée : on conserve l'information telle quelle, sans action inventée.
            items = [AnalysisItem(kind: .information, title: Self.shortTitle(clean), category: CategoryCode.general,
                                  people: extractPeople(clean), priority: .normal, status: .toProcess,
                                  requiresConfirmation: true, sourceExcerpt: clean)]
        }

        let title: String
        if items.count == 1 { title = items[0].title }
        else {
            let joined = items.map(\.title).joined(separator: " · ")
            title = "\(items.count) sujets : " + (joined.count > 80 ? String(joined.prefix(79)) + "…" : joined)
        }
        let summary = items.map { item in
            let catName = categories.first { $0.code == item.category }?.name ?? item.category
            return "• [\(catName)] \(item.title)"
        }.joined(separator: "\n")

        return AnalysisResult(memoTitle: title, summary: summary, items: items, informationDate: informationDate)
    }

    // MARK: - Découpage

    static func splitSentences(_ text: String) -> [String] {
        var sentences: [String] = []
        var current = ""
        let abbreviations: Set<String> = ["cdt", "m", "mme", "cdb", "st", "dr", "n", "no"]
        let chars = Array(text)
        for (i, ch) in chars.enumerated() {
            if ch == "\n" {
                if !current.trimmingCharacters(in: .whitespaces).isEmpty { sentences.append(current) }
                current = ""
                continue
            }
            current.append(ch)
            if ".!?;".contains(ch) {
                if ch == "." {
                    let lastWord = current.dropLast().split(separator: " ").last.map { TextNormalizer.fold(String($0)) } ?? ""
                    let nextIsDigit = i + 1 < chars.count && chars[i + 1].isNumber
                    if abbreviations.contains(lastWord) || nextIsDigit { continue }
                }
                sentences.append(current)
                current = ""
            }
        }
        if !current.trimmingCharacters(in: .whitespaces).isEmpty { sentences.append(current) }
        return sentences.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }

    struct Segment {
        var sentences: [String]
        var category: String?
        var categoryStrength: Double
    }

    func segment(_ sentences: [String]) -> [Segment] {
        var segments: [Segment] = []
        for sentence in sentences {
            let f = TextNormalizer.fold(sentence)
            if Self.isPreamble(f) { continue }
            let (cat, score) = bestCategory(f)
            let startsTopic = Self.topicMarkers.contains { f.hasPrefix($0) } || leadsWithCategory(f)
            if var last = segments.last {
                let strongShift = score >= 3 && last.categoryStrength >= 3 && cat != last.category && !Self.isReminderSentence(f)
                if startsTopic || strongShift {
                    segments.append(Segment(sentences: [sentence], category: cat, categoryStrength: score))
                } else {
                    last.sentences.append(sentence)
                    if last.category == nil || score > last.categoryStrength {
                        last.category = cat
                        last.categoryStrength = max(score, last.categoryStrength)
                    }
                    segments[segments.count - 1] = last
                }
            } else {
                segments.append(Segment(sentences: [sentence], category: cat, categoryStrength: score))
            }
        }
        return segments
    }

    static func isPreamble(_ f: String) -> Bool {
        let patterns = ["plusieurs choses", "quelques choses", "plusieurs points", "quelques points", "plusieurs informations",
                        "voici mes notes", "petit memo", "memo du jour"]
        return patterns.contains { f.contains($0) } && f.count < 90
    }

    static func isReminderSentence(_ f: String) -> Bool {
        reminderMarkers.contains { f.contains($0) } || f.contains("annule le rappel") || f.contains("supprime le rappel")
    }

    /// « Simulateur, appeler… » : la phrase commence par un nom de catégorie suivi d'une virgule.
    func leadsWithCategory(_ f: String) -> Bool {
        guard let comma = f.firstIndex(of: ",") else { return false }
        let head = String(f[..<comma])
        guard head.split(separator: " ").count <= 4 else { return false }
        return bestCategory(head).1 >= 3
    }

    // MARK: - Classification

    func bestCategory(_ folded: String) -> (String?, Double) {
        var best: (String?, Double) = (nil, 0)
        for def in categories {
            var score = 0.0
            for (kw, weight) in def.keywords where Self.containsWord(folded, kw) { score += weight }
            if score > best.1 { best = (def.code, score) }
        }
        // « Mets ça dans les simulateurs » : consigne explicite de classement.
        if let regex = try? NSRegularExpression(pattern: "\\b(?:mets?|range|classe)[- ](?:ca|le|la|les|moi ca)?\\s*(?:dans|en|avec) (?:les |le |la |l')?([a-z' ]+)"),
           let m = regex.firstMatch(in: folded, range: NSRange(location: 0, length: (folded as NSString).length)) {
            let target = (folded as NSString).substring(with: m.range(at: 1))
            for def in categories {
                if def.keywords.keys.contains(where: { target.hasPrefix($0) }) || TextNormalizer.fold(def.name).hasPrefix(target.trimmingCharacters(in: .whitespaces)) {
                    return (def.code, 100)
                }
            }
        }
        return best
    }

    static func containsWord(_ text: String, _ word: String) -> Bool {
        let pattern = "(?<![a-z0-9])" + NSRegularExpression.escapedPattern(for: word) + "s?(?![a-z0-9])"
        return text.range(of: pattern, options: .regularExpression) != nil
    }

    func subcategory(for code: String, folded f: String) -> String? {
        let rules: [String: [(String, String)]] = [
            CategoryCode.simulator: [("permut", "Permutation"), ("annul", "Annulation"), ("reprogramm", "Reprogrammation"),
                                     ("report", "Report"), ("opc", "OPC"), ("lpc", "LPC"), ("zftt", "ZFTT"), ("panne", "Panne FSTD"),
                                     ("maintenance", "Maintenance FSTD"), ("remediation", "Remédiation"), ("recurrent", "Recurrent Training"),
                                     ("requalification", "Requalification"), ("qt", "QT"), ("programm", "Programmation")],
            CategoryCode.groundCourses: [("crm", "CRM"), ("ssp", "SSP"), ("sop", "SOP"), ("marchandises dangereuses", "Marchandises dangereuses"),
                                         ("surete", "Sûreté"), ("rnp", "RNP"), ("lvp", "LVP"), ("cold weather", "Cold Weather"), ("grf", "GRF"), ("brnav", "BRNAV")],
            CategoryCode.lineChecks: [("pas ete recu", "Contrôle non reçu"), ("non recu", "Contrôle non reçu"), ("recuperer", "Document à récupérer"),
                                      ("reprogramm", "Contrôle à reprogrammer"), ("reporte", "Contrôle reporté"), ("annul", "Contrôle annulé"),
                                      ("effectue", "Contrôle effectué"), ("programme", "Contrôle programmé")],
            CategoryCode.lineTraining: [("lifus", "LIFUS"), ("ael", "AEL"), ("mise en ligne", "Mise en ligne"), ("prolong", "Prolongation"),
                                        ("difficult", "Difficultés"), ("bilan", "Bilan"), ("reprogramm", "Reprogrammation")],
            CategoryCode.qualifications: [("requalification", "Requalification"), ("longue absence", "Reprise après longue absence"),
                                          ("qualification de type", "Qualification de type"), ("remediation", "Remédiation")],
            CategoryCode.flightSafety: [("fdm", "FDM"), ("hard landing", "Hard Landing"), ("long touchdown", "Long Touchdown"),
                                        ("windshear", "Windshear"), ("non stabilisee", "Approche non stabilisée"), ("excursion", "Excursion de piste")],
            CategoryCode.documentation: [("manex d", "MANEX D"), ("manex a", "MANEX A"), ("fcom", "FCOM"), ("fctm", "FCTM"),
                                         ("amendement", "Amendement"), ("note de service", "Note de service"), ("syllabus", "Syllabus"), ("formulaire", "Formulaire")],
            CategoryCode.instructors: [("standardisation", "Standardisation"), ("disponibilite", "Disponibilité"), ("tre", "TRE"),
                                       ("tri", "TRI"), ("sfe", "SFE"), ("sfi", "SFI")],
            CategoryCode.administration: [("reunion", "Réunion"), ("compte rendu", "Compte rendu"), ("relance", "Relance"),
                                          ("direct", "Direction des opérations"), ("demande", "Demande")]
        ]
        if code == CategoryCode.evaluationFlights {
            for (word, n) in Self.ordinals where f.contains("\(word) vol") { return "Vol d'évaluation \(n)" }
            return nil
        }
        return rules[code]?.first { Self.containsWordPrefix(f, $0.0) }?.1
    }

    static func containsWordPrefix(_ text: String, _ prefix: String) -> Bool {
        text.range(of: "(?<![a-z0-9])" + NSRegularExpression.escapedPattern(for: prefix), options: .regularExpression) != nil
    }

    // MARK: - Personnes

    static let rankRegex = "\\b([Cc]ommandants?|[Cc]dt|CDT|[Cc]db|CDB|[Cc]aptain|[Cc]apitaine|[Cc]opilote|OPL|[Oo]pl|[Oo]fficier pilote|[Ii]nstructeur|[Ee]xaminateur|[Mm]onsieur|[Mm]adame|Mme|M\\.)\\s+([A-ZÀ-Ý][\\p{L}'-]+)(?:\\s+et\\s+([A-ZÀ-Ý][\\p{L}'-]+))?"
    static let notNames: Set<String> = ["Le", "La", "Les", "De", "Du", "Des", "Pour", "Et", "Qui", "Est", "Il", "Elle", "Ce", "Cette", "Un", "Une", "Concerné", "Concernée"]

    public func extractPeople(_ text: String) -> [String] {
        var people: [String] = []
        func add(_ name: String) {
            let surname = TextNormalizer.fold(name.split(separator: " ").last.map(String.init) ?? name)
            if !people.contains(where: { TextNormalizer.fold($0.split(separator: " ").last.map(String.init) ?? $0) == surname }) {
                people.append(name)
            }
        }
        if let regex = try? NSRegularExpression(pattern: Self.rankRegex) {
            let ns = text as NSString
            for m in regex.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
                let rank = TextNormalizer.fold(ns.substring(with: m.range(at: 1)))
                let prefix: String
                switch rank {
                case _ where rank.hasPrefix("commandant"), "cdt", "cdb", "captain", "capitaine": prefix = "Cdt"
                case "copilote", "opl", "officier pilote": prefix = "OPL"
                case "instructeur": prefix = "Instr."
                case "examinateur": prefix = "Exam."
                case "madame", "mme": prefix = "Mme"
                default: prefix = "M."
                }
                for g in [2, 3] where m.range(at: g).location != NSNotFound {
                    let name = ns.substring(with: m.range(at: g))
                    if !Self.notNames.contains(name) { add("\(prefix) \(name)") }
                }
            }
        }
        let folded = TextNormalizer.fold(text)
        for name in knownPeople where Self.containsWord(folded, TextNormalizer.fold(name)) { add(name) }
        return people
    }

    // MARK: - Construction d'un élément

    func buildItem(from segment: Segment, noReminder: Bool, noteOnly: Bool) -> AnalysisItem? {
        let text = segment.sentences.joined(separator: " ")
        let f = TextNormalizer.fold(text)
        let reminderSentences = segment.sentences.filter { Self.isReminderSentence(TextNormalizer.fold($0)) }
        let contentSentences = segment.sentences.filter { !Self.isReminderSentence(TextNormalizer.fold($0)) }
        let contentText = contentSentences.joined(separator: " ")
        let contentFolded = TextNormalizer.fold(contentText)

        let resolver = FrenchDateResolver(context: context)
        let dates = resolver.findAll(in: contentText)
        let people = extractPeople(text)
        var ambiguities: [String] = []

        // Catégorie : la première phrase compte double.
        var category = segment.category ?? CategoryCode.general
        if let first = segment.sentences.first {
            let (c1, s1) = bestCategory(TextNormalizer.fold(first))
            let (c2, s2) = bestCategory(contentFolded)
            if let c1, s1 * 2 >= s2 { category = c1 } else if let c2 { category = c2 }
        }
        if segment.categoryStrength == 0 && bestCategory(contentFolded).0 == nil { category = CategoryCode.general }

        // Tâches explicites
        var tasks = noteOnly ? [] : extractTasks(from: contentSentences, resolver: resolver)

        // Progression (vols d'évaluation)
        var progress: AnalysisProgress?
        if category == CategoryCode.evaluationFlights || contentFolded.contains("vol") {
            let (p, note, remainingTask) = detectProgress(contentFolded)
            progress = p
            if let note { ambiguities.append(note) }
            if let remainingTask, !noteOnly, !tasks.contains(where: { TextNormalizer.fold($0.title).contains("programmer") }) {
                tasks.append(AnalysisTask(title: remainingTask, origin: .explicit))
            }
            if progress != nil && category != CategoryCode.evaluationFlights && contentFolded.contains("evaluation") {
                category = CategoryCode.evaluationFlights
            }
        }

        let eventDates = dates.filter { $0.qualifier == .event && !isTaskDueDate($0, tasks: tasks) }
        let deadlines = dates.filter { $0.qualifier == .deadline }
        for d in dates where d.isAmbiguous || d.note != nil {
            if let note = d.note { ambiguities.append(note) }
        }

        // Relance (demande adressée à un service / une personne)
        var followUp: AnalysisFollowUp?
        var kind: AnalysisItemKind = .actionable
        if let fu = detectFollowUp(text: contentText) {
            followUp = fu
            kind = .followUp
        }

        // Rappels
        var reminders: [AnalysisReminder] = []
        if !noReminder {
            let eventDays = eventDates.map(\.day)
            for sentence in reminderSentences {
                let sf = TextNormalizer.fold(sentence)
                if sf.contains("annule le rappel") || sf.contains("supprime le rappel") {
                    ambiguities.append("Demande d'annulation d'un rappel existant : à effectuer depuis la vue Rappels.")
                    continue
                }
                let parsed = parseReminder(sentence, eventDays: eventDays, eventTime: eventDates.first?.hasTime == true ? Self.clock(eventDates.first!) : nil)
                reminders.append(contentsOf: parsed.reminders)
                ambiguities.append(contentsOf: parsed.ambiguities)
                if parsed.reminders.contains(where: { $0.type == .followUp }), let date = parsed.reminders.first(where: { $0.type == .followUp })?.date {
                    if followUp != nil { followUp?.followUpDate = date } else {
                        followUp = AnalysisFollowUp(recipient: nil, subject: Self.shortTitle(contentText), requestDate: context.today, followUpDate: date)
                        kind = .followUp
                    }
                }
            }
            // Tâche datée avec heure : rappel proposé à cette heure.
            for task in tasks {
                if let due = task.dueDate, let clock = dueClock(for: task, in: contentSentences, resolver: resolver) {
                    reminders.append(AnalysisReminder(type: .absolute, date: due, time: clock, requiresConfirmation: true))
                }
            }
        }

        if noteOnly && tasks.isEmpty && reminders.isEmpty { kind = .information }

        // Écarte les segments vides (préambule, phrases de liaison).
        let hasSubstance = !tasks.isEmpty || !reminders.isEmpty || !dates.isEmpty || !people.isEmpty ||
            category != CategoryCode.general || progress != nil || followUp != nil || noteOnly
        guard hasSubstance || contentText.count > 40 else { return nil }
        if !hasSubstance { kind = .information }

        let sub = subcategory(for: category, folded: contentFolded)
        let status = inferStatus(contentFolded, tasks: tasks, progress: progress, kind: kind)
        let priority = inferPriority(f)

        // Actions complémentaires suggérées (toujours marquées SUGGESTED).
        if !noteOnly {
            for suggestion in suggestions(category: category, subcategory: sub, folded: contentFolded)
            where !tasks.contains(where: { TextNormalizer.fold($0.title).contains(TextNormalizer.fold(suggestion)) }) {
                tasks.append(AnalysisTask(title: suggestion, origin: .suggested))
            }
        }

        if contentFolded.contains("dossier du") || contentFolded.contains("au dossier") {
            ambiguities.append("Rattachement à un dossier existant demandé : à choisir lors de la validation.")
        }

        var eventTime: String?
        if let withTime = eventDates.first(where: { $0.hasTime }) { eventTime = Self.clock(withTime) }

        let title = makeTitle(category: category, subcategory: sub, people: people, folded: contentFolded,
                              tasks: tasks, followUp: followUp, fallback: contentText)

        var seen = Set<String>()
        return AnalysisItem(kind: kind, title: title, category: category, subcategory: sub, people: people,
                            eventDates: Array(Set(eventDates.map(\.day))).sorted(), eventTime: eventTime,
                            deadline: deadlines.first?.day ?? tasks.compactMap(\.dueDate).min(),
                            priority: priority, status: status, tasks: tasks, reminders: reminders, progress: progress,
                            followUp: followUp, possibleExistingCaseIDs: [], requiresConfirmation: true,
                            ambiguities: ambiguities.filter { seen.insert($0).inserted }, sourceExcerpt: text)
    }

    static func clock(_ d: ResolvedDate) -> String {
        String(format: "%02d:%02d", d.hour ?? 0, d.minute ?? 0)
    }

    // MARK: - Tâches

    struct ClauseTask { var task: AnalysisTask; var dueClock: String? }

    func extractTasks(from sentences: [String], resolver: FrenchDateResolver) -> [AnalysisTask] {
        extractClauseTasks(from: sentences, resolver: resolver).map(\.task)
    }

    func extractClauseTasks(from sentences: [String], resolver: FrenchDateResolver) -> [ClauseTask] {
        var out: [ClauseTask] = []
        for sentence in sentences {
            let sf = TextNormalizer.fold(sentence)
            if sf.contains("il reste") && sf.contains("vol") { continue } // traité par la progression
            let hasTrigger = Self.taskTriggers.contains { sf.contains($0) }
            let ns = sentence as NSString
            let fns = sf as NSString
            guard ns.length == fns.length else { continue }

            // Découpe en propositions : virgules et « et » suivis d'un verbe.
            var cuts: [Int] = [0]
            for verb in Self.actionVerbs {
                var searchRange = NSRange(location: 0, length: fns.length)
                while true {
                    let r = fns.range(of: verb, options: [], range: searchRange)
                    if r.location == NSNotFound { break }
                    let before = r.location == 0 ? "" : fns.substring(with: NSRange(location: max(0, r.location - 4), length: min(4, r.location)))
                    let afterIdx = r.location + r.length
                    let wordEnds = afterIdx >= fns.length || !Self.isLetter(fns, at: afterIdx)
                    let wordStarts = r.location == 0 || !Self.isLetter(fns, at: r.location - 1)
                    if wordStarts && wordEnds && (before.hasSuffix("et ") || before.hasSuffix(", ") || before.hasSuffix(",")) {
                        cuts.append(r.location)
                    }
                    searchRange = NSRange(location: afterIdx, length: fns.length - afterIdx)
                }
            }
            cuts = Array(Set(cuts)).sorted()
            let categoryLead = leadsWithCategory(sf)
            for (i, start) in cuts.enumerated() {
                let end = i + 1 < cuts.count ? cuts[i + 1] : ns.length
                let clause = ns.substring(with: NSRange(location: start, length: end - start))
                let cf = TextNormalizer.fold(clause)
                guard let verbStart = Self.verbStart(in: cf, requireTrigger: !(hasTrigger || categoryLead || i > 0)) else { continue }
                var title = (clause as NSString).substring(from: verbStart)
                var due: DayDate?
                var dueClock: String?
                for d in resolver.findAll(in: title) {
                    let relative = !d.matchedText.contains(where: \.isNumber) || d.hasTime || d.qualifier == .deadline
                    let isMonthDate = Self.containsMonthName(d.matchedText)
                    if d.qualifier == .deadline || (relative && !isMonthDate) {
                        due = d.day
                        if d.hasTime { dueClock = Self.clock(d) }
                        title = Self.removeDateExpression(d, from: title)
                    }
                }
                title = Self.cleanTitle(title)
                guard title.count >= 4 else { continue }
                out.append(ClauseTask(task: AnalysisTask(title: title, origin: .explicit, dueDate: due), dueClock: dueClock))
            }
        }
        return out
    }

    /// Nom de mois en mot entier (« demain » contient « mai » : ne pas le confondre).
    static func containsMonthName(_ text: String) -> Bool {
        let words = Set(TextNormalizer.fold(text).split { !$0.isLetter }.map(String.init))
        return FrenchCalendarNames.months.contains { words.contains($0) }
    }

    static func isLetter(_ ns: NSString, at index: Int) -> Bool {
        guard let scalar = UnicodeScalar(ns.character(at: index)) else { return false }
        return CharacterSet.letters.contains(scalar)
    }

    func dueClock(for task: AnalysisTask, in sentences: [String], resolver: FrenchDateResolver) -> String? {
        extractClauseTasks(from: sentences, resolver: resolver).first { $0.task.title == task.title }?.dueClock
    }

    func isTaskDueDate(_ d: ResolvedDate, tasks: [AnalysisTask]) -> Bool {
        // Les dates relatives utilisées comme échéance d'une tâche ne sont pas des événements.
        let isMonthDate = Self.containsMonthName(d.matchedText) || d.matchedText.contains("/")
        return !isMonthDate && tasks.contains { $0.dueDate == d.day }
    }

    /// Position du verbe d'action dans la proposition (normalisée).
    static func verbStart(in cf: String, requireTrigger: Bool) -> Int? {
        let ns = cf as NSString
        var best: Int?
        for trigger in taskTriggers {
            let r = ns.range(of: trigger)
            if r.location != NSNotFound {
                let after = r.location + r.length
                // Le verbe suit le déclencheur (« il faut vérifier »), éventuellement après un pronom.
                let rest = ns.substring(from: after)
                let skip = ["le ", "la ", "les ", "lui ", "leur ", "encore ", "absolument ", "bien "].first { rest.hasPrefix($0) }?.count ?? 0
                let candidate = after + skip
                if actionVerbs.contains(where: { ns.substring(from: candidate).hasPrefix($0) }) || trigger.contains("penser") || trigger.contains("oublier") {
                    best = min(best ?? Int.max, candidate)
                } else if !rest.isEmpty {
                    best = min(best ?? Int.max, after)
                }
            }
        }
        if let best { return best }
        if requireTrigger { return nil }
        let trimmed = cf.trimmingCharacters(in: CharacterSet(charactersIn: " ,"))
        let offset = (cf as NSString).range(of: trimmed).location
        for verb in actionVerbs where trimmed.hasPrefix(verb + " ") || trimmed == verb {
            return offset == NSNotFound ? 0 : offset
        }
        // « Simulateur, appeler… »
        if let comma = cf.firstIndex(of: ",") {
            let after = cf[cf.index(after: comma)...].trimmingCharacters(in: .whitespaces)
            if actionVerbs.contains(where: { after.hasPrefix($0 + " ") }) {
                return (cf as NSString).range(of: after).location
            }
        }
        return nil
    }

    static func removeDateExpression(_ d: ResolvedDate, from title: String) -> String {
        let folded = TextNormalizer.fold(title) as NSString
        let r = folded.range(of: d.matchedText)
        guard r.location != NSNotFound else { return title }
        var start = r.location
        var length = r.length
        // Préposition qui précède (« avant », « d'ici », « pour », « le »)
        let prefixWindow = folded.substring(to: start)
        for prep in ["avant ", "d'ici ", "pour ", "au plus tard ", "des ", "a partir de "] where prefixWindow.hasSuffix(prep) {
            start -= prep.count
            length += prep.count
            break
        }
        // Heure attenante (« demain à 10 heures »)
        let after = folded.substring(from: start + length)
        if let regex = try? NSRegularExpression(pattern: "^\\s*a\\s+(\\d{1,2}\\s?(heures?|h)(\\s?\\d{2})?\\b|midi\\b)"),
           let m = regex.firstMatch(in: after, range: NSRange(location: 0, length: (after as NSString).length)) {
            length += m.range.length
        }
        let ns = title as NSString
        guard start >= 0, start + length <= ns.length else { return title }
        return ns.replacingCharacters(in: NSRange(location: start, length: length), with: " ")
    }

    static func cleanTitle(_ raw: String) -> String {
        var t = raw.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn: ".,;:!?")))
        while t.contains("  ") { t = t.replacingOccurrences(of: "  ", with: " ") }
        for suffix in [" et", " puis", " aussi", " ensuite"] where TextNormalizer.fold(t).hasSuffix(suffix) {
            t = String(t.dropLast(suffix.count))
        }
        t = t.trimmingCharacters(in: CharacterSet.whitespaces.union(CharacterSet(charactersIn: ".,;:")))
        guard let first = t.first else { return t }
        return first.uppercased() + t.dropFirst()
    }

    static func shortTitle(_ text: String) -> String {
        let t = cleanTitle(text)
        return t.count > 60 ? String(t.prefix(59)) + "…" : t
    }

    // MARK: - Rappels

    struct ParsedReminder { var reminders: [AnalysisReminder]; var ambiguities: [String] }

    func parseReminder(_ sentence: String, eventDays: [DayDate], eventTime: String?) -> ParsedReminder {
        let sf = TextNormalizer.fold(sentence)
        let isFollowUp = sf.contains("relance") || sf.contains("si je n'ai pas") || sf.contains("sans reponse")
        var ambiguities: [String] = []
        let reference = eventDays.first
        if eventDays.count > 1 {
            ambiguities.append("Confirmer la date de référence du rappel (le \(eventDays[0].frenchShort) ou le \(eventDays[1].frenchShort)).")
        }

        // Décalages relatifs à l'événement
        let number = FrenchDateResolver.numberPattern
        let relativePatterns: [(String, (NSTextCheckingResult, NSString) -> AnalysisReminder?)] = [
            ("\\b" + number + "\\s+jours?\\s+avant\\b", { m, ns in
                guard let n = FrenchDateResolver.parseNumber(ns.substring(with: m.range(at: 1))) else { return nil }
                return AnalysisReminder(type: .relative, offsetDays: -n, referenceDate: reference)
            }),
            ("\\b" + number + "\\s+semaines?\\s+avant\\b", { m, ns in
                guard let n = FrenchDateResolver.parseNumber(ns.substring(with: m.range(at: 1))) else { return nil }
                return AnalysisReminder(type: .relative, offsetDays: -7 * n, referenceDate: reference)
            }),
            ("\\b" + number + "\\s+heures?\\s+avant\\b", { m, ns in
                guard let n = FrenchDateResolver.parseNumber(ns.substring(with: m.range(at: 1))) else { return nil }
                return AnalysisReminder(type: .relative, offsetHours: -n, referenceDate: reference)
            }),
            ("\\bla veille\\b", { _, _ in AnalysisReminder(type: .relative, offsetDays: -1, referenceDate: reference) }),
            ("\\ble jour meme\\b|\\ble jour j\\b", { _, _ in AnalysisReminder(type: .relative, offsetDays: 0, referenceDate: reference) })
        ]
        var reminders: [AnalysisReminder] = []
        let ns = sf as NSString
        for (pattern, make) in relativePatterns {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { continue }
            for m in regex.matches(in: sf, range: NSRange(location: 0, length: ns.length)) {
                if let r = make(m, ns) { reminders.append(r) }
            }
        }
        if !reminders.isEmpty {
            if reference == nil { ambiguities.append("Rappel relatif sans date d'événement identifiée : à préciser.") }
            return ParsedReminder(reminders: reminders, ambiguities: ambiguities)
        }

        // Dates absolues (« rappelle-moi demain », « relance-moi vendredi »)
        let resolver = FrenchDateResolver(context: context)
        let found = resolver.findAll(in: sentence)
        for d in found {
            reminders.append(AnalysisReminder(type: isFollowUp ? .followUp : .absolute, date: d.day,
                                              time: d.hasTime ? Self.clock(d) : nil, requiresConfirmation: true))
            if let note = d.note { ambiguities.append(note) }
        }
        if reminders.isEmpty {
            ambiguities.append("Rappel demandé sans date exploitable : à préciser.")
        }
        return ParsedReminder(reminders: reminders, ambiguities: ambiguities)
    }

    // MARK: - Relances

    func detectFollowUp(text: String) -> AnalysisFollowUp? {
        let f = TextNormalizer.fold(text)
        let pattern = "\\bj'ai (?:demande|ecrit|envoye un mail|envoye un message|sollicite|interroge|saisi|relance)\\s+(?:a\\s+)?((?:la |le |les |l')?[a-z' -]{2,40}?)\\s+(?:de |d'|pour |si |concernant |au sujet )"
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let m = regex.firstMatch(in: f, range: NSRange(location: 0, length: (f as NSString).length)) else { return nil }
        let ns = text as NSString
        guard ns.length == (f as NSString).length else { return nil }
        let recipient = Self.cleanTitle(ns.substring(with: m.range(at: 1)))
        let subjectStart = m.range.location + m.range.length
        var subject = ns.substring(from: subjectStart)
        if let dot = subject.firstIndex(where: { ".;!?".contains($0) }) { subject = String(subject[..<dot]) }
        return AnalysisFollowUp(recipient: recipient, subject: Self.cleanTitle(subject), requestDate: context.today, followUpDate: nil)
    }

    // MARK: - Statut, priorité, progression

    func inferStatus(_ f: String, tasks: [AnalysisTask], progress: AnalysisProgress?, kind: AnalysisItemKind) -> CaseStatus {
        if kind == .information { return .toProcess }
        if (f.contains("annule") || f.contains("annulee")) && !f.contains("annule le rappel") { return .cancelled }
        if f.contains("reporte") || f.contains("deplace") || f.contains("a reprogrammer") || f.contains("reprogrammer ce") { return .toReschedule }
        if f.contains("bloque") { return .blocked }
        if f.contains("en attente de confirmation") || f.contains("souhaite permuter") || f.contains("demande de permutation") { return .waitingConfirmation }
        if kind == .followUp || f.contains("en attente de reponse") || f.contains("pas encore de reponse") { return .waitingResponse }
        if f.contains("a confirme") || f.contains("est confirme") || f.contains("a ete confirme") { return .scheduled }
        if f.contains("en attente") { return .waitingConfirmation }
        if let p = progress, p.completed > 0, p.completed < p.total { return .inProgress }
        if tasks.contains(where: { $0.origin == .explicit && TextNormalizer.fold($0.title).hasPrefix("confirmer") }) { return .waitingConfirmation }
        if !tasks.isEmpty { return .todo }
        return .toProcess
    }

    func inferPriority(_ f: String) -> Priority {
        if ["tres urgent", "critique", "extremement urgent", "immediatement"].contains(where: { f.contains($0) }) { return .critical }
        if ["urgent", "urgence", "au plus vite", "asap", "prioritaire", "rapidement"].contains(where: { f.contains($0) }) { return .high }
        if ["pas urgent", "quand j'aurai le temps", "a l'occasion"].contains(where: { f.contains($0) }) { return .low }
        return .normal
    }

    /// (progression, ambiguïté éventuelle, tâche « programmer les vols restants »)
    func detectProgress(_ f: String) -> (AnalysisProgress?, String?, String?) {
        var completed: Int?
        var remaining: Int?
        let ns = f as NSString
        let ordinalAlternation = Self.ordinals.keys.sorted { $0.count > $1.count }.joined(separator: "|")
        let completedPatterns = [
            "\\b(?:termine|fait|effectue|realise|passe|valide)\\s+(?:son|le|sa)\\s+(" + ordinalAlternation + ")\\s+vol",
            "\\b(" + ordinalAlternation + ")\\s+vol(?:\\s+d'evaluation)?\\s+(?:est|a ete)\\s+(?:effectue|termine|fait|realise)",
            "\\b(?:a fait|a effectue|a termine|a realise)\\s+" + FrenchDateResolver.numberPattern + "\\s+vols?",
            "\\b" + FrenchDateResolver.numberPattern + "\\s+vols?\\s+(?:d'evaluation\\s+)?(?:effectues|faits|realises|termines)"
        ]
        for p in completedPatterns {
            guard let regex = try? NSRegularExpression(pattern: p),
                  let m = regex.firstMatch(in: f, range: NSRange(location: 0, length: ns.length)) else { continue }
            let token = ns.substring(with: m.range(at: 1))
            completed = Self.ordinals[token] ?? FrenchDateResolver.parseNumber(token)
            if completed != nil { break }
        }
        if let regex = try? NSRegularExpression(pattern: "\\breste\\s+(?:encore\\s+)?" + FrenchDateResolver.numberPattern + "\\s+vols?"),
           let m = regex.firstMatch(in: f, range: NSRange(location: 0, length: ns.length)) {
            remaining = FrenchDateResolver.parseNumber(ns.substring(with: m.range(at: 1)))
        }
        guard completed != nil || remaining != nil else { return (nil, nil, nil) }
        var total = evaluationFlightsTotal
        var note: String?
        if let c = completed, let r = remaining, c + r != total {
            note = "Total de vols déduit du mémo : \(c + r) (programme configuré : \(total)). À vérifier."
            total = c + r
        }
        let done = completed ?? max(0, total - (remaining ?? 0))
        let left = remaining ?? max(0, total - done)
        let task: String? = left > 0 && remaining != nil
            ? "Programmer \(left == 1 ? "le vol restant" : "les \(left) vols restants")"
            : nil
        return (AnalysisProgress(completed: min(done, total), total: total), note, task)
    }

    // MARK: - Suggestions et titres

    func suggestions(category: String, subcategory: String?, folded f: String) -> [String] {
        switch (category, subcategory) {
        case (CategoryCode.simulator, "Permutation"): return ["Confirmer la permutation", "Informer les pilotes"]
        case (CategoryCode.simulator, "Annulation"): return ["Informer les personnes concernées"]
        case (CategoryCode.simulator, "Report"), (CategoryCode.simulator, "Reprogrammation"): return ["Proposer une nouvelle date"]
        case (CategoryCode.lineChecks, "Contrôle non reçu"): return ["Relancer pour obtenir le document"]
        default: return []
        }
    }

    func makeTitle(category: String, subcategory: String?, people: [String], folded f: String,
                   tasks: [AnalysisTask], followUp: AnalysisFollowUp?, fallback: String) -> String {
        let surnames = people.map { $0.split(separator: " ").last.map(String.init) ?? $0 }
        let withPeople: (String) -> String = { base in people.isEmpty ? base : "\(base) – \(people.joined(separator: ", "))" }
        if let fu = followUp {
            return "Relance \(fu.recipient ?? "") – \(fu.subject)".replacingOccurrences(of: "  ", with: " ").prefix(80).description
        }
        switch category {
        case CategoryCode.simulator:
            if subcategory == "Permutation", surnames.count >= 2 { return "Permutation \(surnames[0]) / \(surnames[1])" }
            return withPeople(subcategory.map { "Simulateur – \($0)" } ?? "Simulateur")
        case CategoryCode.lineChecks:
            if f.contains("recuperer"), let p = people.first { return "Récupération du Line Check du \(p)" }
            return withPeople(subcategory ?? "Line Check")
        case CategoryCode.groundCourses:
            let course = subcategory ?? "Cours au sol"
            if f.contains("confirmer") && f.contains("instructeur") { return "Confirmation instructeur \(course)" }
            return withPeople("Cours \(course)")
        case CategoryCode.evaluationFlights:
            return withPeople("Vols d'évaluation")
        default:
            if let first = tasks.first(where: { $0.origin == .explicit }) { return first.title }
            return Self.shortTitle(fallback)
        }
    }
}
