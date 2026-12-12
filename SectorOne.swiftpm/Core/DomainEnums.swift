import Foundation

// MARK: - Statuts métier

/// Statut métier d'un dossier. Le retard n'est PAS un statut : il est calculé
/// à partir de l'échéance (voir `OverdueCalculator`).
public enum CaseStatus: String, Codable, CaseIterable, Sendable {
    case draft = "DRAFT"
    case toProcess = "TO_PROCESS"
    case todo = "TODO"
    case scheduled = "SCHEDULED"
    case inProgress = "IN_PROGRESS"
    case waitingResponse = "WAITING_RESPONSE"
    case waitingConfirmation = "WAITING_CONFIRMATION"
    case waitingValidation = "WAITING_VALIDATION"
    case toFollowUp = "TO_FOLLOW_UP"
    case toReschedule = "TO_RESCHEDULE"
    case blocked = "BLOCKED"
    case done = "DONE"
    case cancelled = "CANCELLED"
    case archived = "ARCHIVED"

    public var label: String {
        switch self {
        case .draft: return "Brouillon"
        case .toProcess: return "À traiter"
        case .todo: return "À faire"
        case .scheduled: return "Programmé"
        case .inProgress: return "En cours"
        case .waitingResponse: return "En attente de réponse"
        case .waitingConfirmation: return "En attente de confirmation"
        case .waitingValidation: return "En attente de validation"
        case .toFollowUp: return "À relancer"
        case .toReschedule: return "À reprogrammer"
        case .blocked: return "Bloqué"
        case .done: return "Terminé"
        case .cancelled: return "Annulé"
        case .archived: return "Archivé"
        }
    }

    /// Un dossier « ouvert » apparaît dans les vues de travail.
    public var isOpen: Bool {
        switch self {
        case .done, .cancelled, .archived: return false
        default: return true
        }
    }

    public var isWaiting: Bool {
        switch self {
        case .waitingResponse, .waitingConfirmation, .waitingValidation, .toFollowUp: return true
        default: return false
        }
    }
}

public enum TaskStatus: String, Codable, CaseIterable, Sendable {
    case todo = "TODO"
    case inProgress = "IN_PROGRESS"
    case waiting = "WAITING"
    case done = "DONE"
    case cancelled = "CANCELLED"

    public var label: String {
        switch self {
        case .todo: return "À faire"
        case .inProgress: return "En cours"
        case .waiting: return "En attente"
        case .done: return "Terminé"
        case .cancelled: return "Annulé"
        }
    }

    public var isOpen: Bool { self != .done && self != .cancelled }
}

public enum Priority: String, Codable, CaseIterable, Sendable, Comparable {
    case critical = "CRITICAL"
    case high = "HIGH"
    case normal = "NORMAL"
    case low = "LOW"

    public var label: String {
        switch self {
        case .critical: return "Critique"
        case .high: return "Haute"
        case .normal: return "Normale"
        case .low: return "Faible"
        }
    }

    /// Plus petit = plus urgent.
    public var rank: Int {
        switch self {
        case .critical: return 0
        case .high: return 1
        case .normal: return 2
        case .low: return 3
        }
    }

    public static func < (lhs: Priority, rhs: Priority) -> Bool { lhs.rank < rhs.rank }
}

/// Origine d'une action : dictée explicitement ou suggérée par l'analyse.
public enum ItemOrigin: String, Codable, Sendable {
    case explicit = "EXPLICIT"
    case suggested = "SUGGESTED"
}

public enum MemoProcessingStatus: String, Codable, CaseIterable, Sendable {
    case recorded = "RECORDED"                 // audio sauvegardé, rien d'autre
    case pendingTranscription = "PENDING_TRANSCRIPTION"
    case transcribing = "TRANSCRIBING"
    case transcribed = "TRANSCRIBED"           // texte dispo, non analysé
    case pendingAnalysis = "PENDING_ANALYSIS"  // en file d'attente (ex. hors ligne)
    case analyzing = "ANALYZING"
    case awaitingValidation = "AWAITING_VALIDATION"
    case validated = "VALIDATED"
    case keptWithoutAnalysis = "KEPT_WITHOUT_ANALYSIS"
    case transcriptionFailed = "TRANSCRIPTION_FAILED"
    case analysisFailed = "ANALYSIS_FAILED"

    public var label: String {
        switch self {
        case .recorded: return "Enregistré"
        case .pendingTranscription: return "Transcription en attente"
        case .transcribing: return "Transcription…"
        case .transcribed: return "Transcrit"
        case .pendingAnalysis: return "Analyse en attente"
        case .analyzing: return "Analyse…"
        case .awaitingValidation: return "À valider"
        case .validated: return "Traité"
        case .keptWithoutAnalysis: return "Conservé sans analyse"
        case .transcriptionFailed: return "Échec transcription"
        case .analysisFailed: return "Échec analyse"
        }
    }

    /// Les mémos qui doivent apparaître dans la Boîte de réception.
    public var needsAttention: Bool {
        switch self {
        case .validated, .keptWithoutAnalysis: return false
        default: return true
        }
    }
}

public enum ReminderStatus: String, Codable, CaseIterable, Sendable {
    case proposed = "PROPOSED"     // proposé, non validé
    case scheduled = "SCHEDULED"   // notification locale programmée
    case pendingSlot = "PENDING_SLOT" // valide mais hors des 64 notifications système (reprogrammé plus tard)
    case delivered = "DELIVERED"
    case done = "DONE"
    case disabled = "DISABLED"

    public var label: String {
        switch self {
        case .proposed: return "Proposé"
        case .scheduled: return "Programmé"
        case .pendingSlot: return "En attente de créneau"
        case .delivered: return "Délivré"
        case .done: return "Terminé"
        case .disabled: return "Désactivé"
        }
    }
}

public enum ReminderKind: String, Codable, Sendable {
    case absolute = "ABSOLUTE"   // date/heure précise
    case relative = "RELATIVE"   // décalage par rapport à une date de référence
    case followUp = "FOLLOW_UP"  // relance si pas de réponse
}

public enum EventKind: String, Codable, CaseIterable, Sendable {
    case simulator = "SIMULATOR"
    case groundCourse = "GROUND_COURSE"
    case instructionFlight = "INSTRUCTION_FLIGHT"
    case evaluationFlight = "EVALUATION_FLIGHT"
    case lineCheck = "LINE_CHECK"
    case meeting = "MEETING"
    case deadline = "DEADLINE"
    case followUp = "FOLLOW_UP"
    case qualification = "QUALIFICATION"
    case reminder = "REMINDER"
    case other = "OTHER"

    public var label: String {
        switch self {
        case .simulator: return "Séance simulateur"
        case .groundCourse: return "Cours au sol"
        case .instructionFlight: return "Vol d'instruction"
        case .evaluationFlight: return "Vol d'évaluation"
        case .lineCheck: return "Line Check"
        case .meeting: return "Réunion"
        case .deadline: return "Échéance"
        case .followUp: return "Relance"
        case .qualification: return "Qualification"
        case .reminder: return "Rappel"
        case .other: return "Autre"
        }
    }
}

public enum MemoSourceType: String, Codable, Sendable {
    case voice = "VOICE"
    case text = "TEXT"
    case note = "NOTE"
}
