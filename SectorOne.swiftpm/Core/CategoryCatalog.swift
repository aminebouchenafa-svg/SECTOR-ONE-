import Foundation

/// Définition d'une catégorie par défaut (cahier des charges §11).
/// Ces valeurs servent à initialiser la base ; l'utilisateur peut ensuite
/// tout renommer, recolorer, réordonner, fusionner ou désactiver.
public struct CategoryDefinition: Sendable, Hashable {
    public let code: String
    public let name: String
    public let colorHex: String
    public let icon: String            // SF Symbol
    public let subcategories: [String]
    /// Mots-clés (forme normalisée : minuscules, sans accents) servant à la classification locale.
    public let keywords: [String: Double]

    public init(code: String, name: String, colorHex: String, icon: String, subcategories: [String], keywords: [String: Double]) {
        self.code = code
        self.name = name
        self.colorHex = colorHex
        self.icon = icon
        self.subcategories = subcategories
        self.keywords = keywords
    }
}

public enum CategoryCode {
    public static let simulator = "SIMULATEUR"
    public static let lineTraining = "INSTRUCTION_LIGNE"
    public static let plTraining = "INSTRUCTION_PL"
    public static let evaluationFlights = "VOLS_EVALUATION"
    public static let lineChecks = "LINE_CHECKS"
    public static let groundCourses = "COURS_SOL"
    public static let instructors = "INSTRUCTEURS"
    public static let qualifications = "QUALIFICATIONS"
    public static let flightSafety = "SECURITE_VOLS"
    public static let documentation = "DOCUMENTATION"
    public static let administration = "ADMINISTRATION"
    public static let projects = "PROJETS"
    public static let general = "INFORMATIONS"
}

public enum CategoryCatalog {
    public static let all: [CategoryDefinition] = [
        CategoryDefinition(
            code: CategoryCode.simulator, name: "Simulateur / FSTD", colorHex: "#3B82F6", icon: "gauge.with.dots.needle.67percent",
            subcategories: ["Programmation", "Permutation", "Annulation", "Report", "Reprogrammation", "OPC", "LPC", "QT", "ZFTT",
                            "Recurrent Training", "Recyclage", "Maintien de compétences", "Remédiation", "Entraînement ciblé",
                            "Requalification", "Disponibilité instructeur", "Disponibilité simulateur", "Panne FSTD", "Maintenance FSTD", "Autres"],
            keywords: ["simulateur": 3, "simu": 3, "fstd": 3, "ffs": 3, "seance": 2, "permutation": 3, "permuter": 3,
                       "opc": 3, "lpc": 3, "zftt": 3, "recurrent": 2, "slot": 1.5]),
        CategoryDefinition(
            code: CategoryCode.lineTraining, name: "Instruction en ligne", colorHex: "#14B8A6", icon: "airplane.departure",
            subcategories: ["AEL", "LIFUS", "Mise en ligne", "Suivi des stagiaires", "Affectation instructeur", "Progression",
                            "Difficultés", "Vol supplémentaire", "Prolongation", "Fin d'instruction", "Bilan", "Reprogrammation"],
            keywords: ["instruction en ligne": 4, "lifus": 4, "ael": 3, "mise en ligne": 4, "stagiaire": 2]),
        CategoryDefinition(
            code: CategoryCode.plTraining, name: "Instruction PL", colorHex: "#8B5CF6", icon: "person.badge.shield.checkmark",
            subcategories: ["Programmation", "Suivi individuel", "Affectation instructeur", "Progression", "Évaluation",
                            "Difficultés", "Bilan", "Validation"],
            keywords: ["instruction pl": 5, "pl": 1.5]),
        CategoryDefinition(
            code: CategoryCode.evaluationFlights, name: "Vols d'évaluation", colorHex: "#F59E0B", icon: "checklist.checked",
            subcategories: ["Vol d'évaluation 1", "Vol d'évaluation 2", "Vol d'évaluation 3", "Vol d'évaluation 4",
                            "Vol d'évaluation 5", "Vol supplémentaire", "Bilan final", "Validation", "Reprogrammation"],
            keywords: ["vol d'evaluation": 5, "vols d'evaluation": 5, "vol d evaluation": 5, "vols d evaluation": 5, "evaluation": 1.5]),
        CategoryDefinition(
            code: CategoryCode.lineChecks, name: "Line Checks", colorHex: "#6366F1", icon: "checkmark.seal",
            subcategories: ["Contrôle effectué", "Contrôle programmé", "Contrôle à programmer", "Contrôle à reprogrammer",
                            "Contrôle non reçu", "Contrôle reporté", "Contrôle annulé", "Document à récupérer", "Échéance à surveiller"],
            keywords: ["line check": 5, "line checks": 5, "controle en ligne": 5, "lc": 2]),
        CategoryDefinition(
            code: CategoryCode.groundCourses, name: "Cours au sol", colorHex: "#06B6D4", icon: "graduationcap",
            subcategories: ["CRM", "SSP", "SOP", "Marchandises dangereuses", "Sûreté", "RNP", "LVP", "Cold Weather", "GRF",
                            "BRNAV", "Formation technique", "Formation périodique", "Formation réglementaire", "Formation instructeurs", "Autres"],
            keywords: ["cours au sol": 5, "cours": 2, "crm": 4, "ssp": 4, "marchandises dangereuses": 4, "surete": 3,
                       "cold weather": 4, "grf": 3, "rnp": 2, "lvp": 2, "brnav": 3, "salle": 1]),
        CategoryDefinition(
            code: CategoryCode.instructors, name: "Instructeurs et examinateurs", colorHex: "#EC4899", icon: "person.2.badge.gearshape",
            subcategories: ["TRI", "TRE", "SFI", "SFE", "Instructeurs sol", "Disponibilité", "Affectation", "Réunion",
                            "Standardisation", "Maintien de compétences", "Qualification", "Renouvellement", "Suivi individuel"],
            keywords: ["tri": 2, "tre": 2, "sfi": 2, "sfe": 2, "examinateur": 2, "standardisation": 3, "instructeur": 0.8]),
        CategoryDefinition(
            code: CategoryCode.qualifications, name: "Qualifications", colorHex: "#F97316", icon: "rosette",
            subcategories: ["Qualification de type", "Requalification", "Reprise après longue absence", "Programme adapté",
                            "Maintien de compétences", "Remédiation", "Programme complémentaire", "Évaluation", "Suivi administratif", "Validation"],
            keywords: ["qualification": 3, "requalification": 4, "qt": 2.5, "longue absence": 4, "remediation": 2]),
        CategoryDefinition(
            code: CategoryCode.flightSafety, name: "Sécurité des vols", colorHex: "#EF4444", icon: "exclamationmark.shield",
            subcategories: ["FDM", "Événement opérationnel", "Hard Landing", "Long Touchdown", "Approche non stabilisée",
                            "Windshear", "Excursion de piste", "Sortie grande vitesse", "Entraînement ciblé",
                            "Sensibilisation équipages", "Retour d'expérience", "Note de sécurité", "Action corrective"],
            keywords: ["fdm": 4, "hard landing": 5, "long touchdown": 5, "windshear": 4, "approche non stabilisee": 5,
                       "excursion": 4, "securite des vols": 5, "evenement": 1.5, "rex": 2]),
        CategoryDefinition(
            code: CategoryCode.documentation, name: "Documentation", colorHex: "#64748B", icon: "doc.text",
            subcategories: ["MANEX D", "MANEX A", "SOP", "FCOM", "FCTM", "Syllabus", "Amendement", "Révision",
                            "Note de service", "Formulaire", "Questionnaire", "Banque de questions", "Support de cours"],
            keywords: ["manex": 4, "fcom": 4, "fctm": 4, "amendement": 4, "revision": 2, "note de service": 4,
                       "formulaire": 3, "questionnaire": 3, "omd": 3]),
        CategoryDefinition(
            code: CategoryCode.administration, name: "Administration et coordination", colorHex: "#94A3B8", icon: "building.2",
            subcategories: ["Direction des opérations", "Sous-direction formation", "Sous-direction PNT", "Programmation",
                            "Réunion", "Mail", "Demande", "Validation", "Relance", "Projet", "Compte rendu"],
            keywords: ["direction": 2, "directeur": 2, "sous-direction": 3, "reunion": 2.5, "compte rendu": 3, "mail": 1, "programmation": 0.8]),
        CategoryDefinition(
            code: CategoryCode.projects, name: "Projets du secteur", colorHex: "#0EA5E9", icon: "hammer",
            subcategories: ["Nouveau syllabus", "Création d'un programme", "Amélioration des formulaires",
                            "Développement d'applications", "Standardisation", "Banque de questionnaires",
                            "Projet documentaire", "Amélioration des processus", "Autres initiatives"],
            keywords: ["projet": 3, "syllabus": 3, "application": 1.5]),
        CategoryDefinition(
            code: CategoryCode.general, name: "Informations générales", colorHex: "#A1A1AA", icon: "info.circle",
            subcategories: [],
            keywords: [:])
    ]

    public static func definition(for code: String) -> CategoryDefinition? {
        all.first { $0.code == code }
    }
}
