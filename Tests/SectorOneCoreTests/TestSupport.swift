import Foundation
@testable import SectorOneCore

/// Données de test FICTIVES (aucun pilote réel).
enum Fixture {
    static let algiers = TimeZone(identifier: "Africa/Algiers")!

    /// Lundi 14 décembre 2026, 10 h 00 (Alger).
    static var monday: Date {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = algiers
        return cal.date(from: DateComponents(year: 2026, month: 12, day: 14, hour: 10, minute: 0))!
    }

    static var context: DateContext { DateContext(referenceDate: monday, timeZone: algiers) }

    static func day(_ iso: String) -> DayDate { DayDate(iso: iso)! }

    /// Exemple complet du cahier des charges §10 (noms fictifs).
    static let fullExample = """
    Aujourd'hui, j'ai plusieurs choses à noter. Pour le simulateur, le commandant Benali souhaite permuter sa séance du 22 décembre avec le commandant Amrani prévu le 24 décembre. Il faut vérifier la disponibilité de l'instructeur et contacter la programmation. Rappelle-moi trois jours avant. Ensuite, je dois récupérer le Line Check du commandant Karim avant vendredi. Concernant le CRM, il faut confirmer l'instructeur pour le cours du 28 décembre. Et pour les vols d'évaluation, le commandant Ali a terminé son troisième vol. Il lui reste deux vols à programmer.
    """
}
